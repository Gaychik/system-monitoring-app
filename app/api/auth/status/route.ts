import { NextResponse, type NextRequest } from "next/server";
import { createSessionToken } from "@/lib/server/jwt";
import { handleRouteError } from "@/lib/server/http";
import { getAuthStatus } from "@/lib/server/services/auth";
import { setSessionCookie } from "@/lib/server/session";

export const runtime = "nodejs";

/**
 * Polling-эндпоинт для браузера после POST /api/auth/init.
 * Когда бот подтвердил токен, здесь выдаётся HttpOnly JWT-cookie.
 */
export async function GET(request: NextRequest) {
  try {
    const token = request.nextUrl.searchParams.get("token");
    const result = await getAuthStatus(token);
    const response = NextResponse.json(
      { success: true, data: result.data },
      { headers: { "Cache-Control": "no-store" } },
    );
    if (result.user) {
      const session = createSessionToken(result.user.id);
      setSessionCookie(response, session.token, session.expiresAt);
    }
    return response;
  } catch (error) {
    return handleRouteError(error);
  }
}
