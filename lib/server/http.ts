import type { ApiErrorCode } from "@/lib/types";
import { ApiError, badRequest } from "@/lib/server/errors";

export function ok<T>(data: T, status = 200, headers?: HeadersInit): Response {
  return Response.json({ success: true, data }, { status, headers });
}

export function fail(
  code: ApiErrorCode | string,
  message: string,
  status: number,
): Response {
  return Response.json(
    { success: false, error: { code, message } },
    { status },
  );
}

export function handleRouteError(error: unknown): Response {
  if (error instanceof ApiError) {
    return fail(error.code, error.message, error.status);
  }
  console.error("[api] unexpected error", error);
  return fail("INTERNAL_ERROR", "Внутренняя ошибка сервера. Попробуйте ещё раз.", 500);
}

export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (!text.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw badRequest("Некорректный JSON в теле запроса.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw badRequest("Тело запроса должно быть JSON-объектом.");
  }
  return parsed as Record<string, unknown>;
}
