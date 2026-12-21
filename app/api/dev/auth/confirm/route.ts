import type { NextRequest } from "next/server";
import { handleRouteError, fail, ok, readJsonObject } from "@/lib/server/http";
import { isMockAuthEnabled } from "@/lib/server/env";
import { repository } from "@/lib/server/db";
import { DEMO_MESSENGER_IDS } from "@/lib/server/db/seed";
import { confirmAuth } from "@/lib/server/services/auth";

export const runtime = "nodejs";

/**
 * Локальный «мок-бот»: подтверждает вход без Telegram/Max.
 * Работает только при MOCK_AUTH_ENABLED=true и никогда не светит
 * INTERNAL_API_KEY в браузер. Это не замена /api/auth/confirm,
 * а удобный симулятор для разработки.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isMockAuthEnabled()) {
      return fail("NOT_FOUND", "Локальный вход отключён.", 404);
    }
    const body = await readJsonObject(request);
    if (typeof body.token !== "string" || !body.token.trim()) {
      return fail("VALIDATION_ERROR", "Укажите token.", 400);
    }
    const token = body.token.trim();
    const tokenRecord = await repository.getAuthTokenByToken(token);
    if (!tokenRecord) {
      return fail("TOKEN_INVALID", "Токен авторизации не найден.", 400);
    }
    const asAdmin = body.as_admin === true;
    const provider = tokenRecord.provider;
    const messengerId = asAdmin
      ? DEMO_MESSENGER_IDS.admin[provider]
      : DEMO_MESSENGER_IDS.user[provider];
    const result = await confirmAuth(
      {
        token,
        provider,
        messenger_user_id: messengerId,
        username: asAdmin ? "admin" : "demo_user",
        first_name: asAdmin ? "Мария" : "Демо",
        last_name: asAdmin ? "Орлова" : "Пользователь",
      },
      { new_user_role_override: asAdmin ? "admin" : "student" },
    );
    return ok(
      {
        user_id: result.user.id,
        is_new_user: result.is_new_user,
        role: result.user.role,
      },
      200,
      { "Cache-Control": "no-store" },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
