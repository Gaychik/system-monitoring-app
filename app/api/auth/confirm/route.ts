import type { NextRequest } from "next/server";
import { assertInternalApiKey } from "@/lib/server/session";
import { handleRouteError, ok, readJsonObject } from "@/lib/server/http";
import { confirmAuth } from "@/lib/server/services/auth";

export const runtime = "nodejs";

/**
 * Внутренний эндпоинт для Telegram/Max-ботов.
 * Защищён заголовком X-Internal-Api-Key (значение из INTERNAL_API_KEY).
 */
export async function POST(request: NextRequest) {
  try {
    assertInternalApiKey(request);
    const body = await readJsonObject(request);
    const result = await confirmAuth({
      token: body.token,
      provider: body.provider,
      messenger_user_id: body.messenger_user_id,
      username: body.username,
      first_name: body.first_name,
      last_name: body.last_name,
    });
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
