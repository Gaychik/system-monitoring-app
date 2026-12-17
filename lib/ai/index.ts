import { ApiError } from "@/lib/server/errors";
import { getAiTimeoutMs } from "@/lib/server/env";
import { analyzeTicketWithMock } from "@/lib/ai/mock";
import type { AiAnalysis } from "@/lib/types";
import type { AiAnalysisInput } from "@/lib/ai/types";

/**
 * Единственная точка замены AI-провайдера.
 *
 * Сейчас здесь вызывается заглушка из lib/ai/mock.ts. Когда команда Qwen
 * поднимет сервер, замените analyzeTicketWithMock(...) на вызов
 * OpenAI-совместимого /v1/chat/completions с системным промптом из ТЗ.
 * Таймаут 7 секунд и fallback на ручную отправку уже реализованы здесь
 * и в UI — трогать их не нужно.
 */
export async function analyzeTicket(input: AiAnalysisInput): Promise<AiAnalysis> {
  const timeoutMs = getAiTimeoutMs();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      analyzeTicketWithMock(input),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("AI_TIMEOUT"));
        }, timeoutMs);
      }),
    ]);
    return result;
  } catch (error) {
    console.warn(
      "[ai] анализ недоступен, UI предложит отправить заявку без ИИ:",
      error instanceof Error ? error.message : "unknown",
    );
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      503,
      "AI_UNAVAILABLE",
      "ИИ-помощник временно недоступен. Заявку можно отправить администратору без анализа.",
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type { AiAnalysisInput };
