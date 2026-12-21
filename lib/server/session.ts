import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getInternalApiKey, isSessionCookieSecure, getSessionTtlDays } from "@/lib/server/env";
import { ApiError, forbidden, unauthorized } from "@/lib/server/errors";
import { verifySessionToken } from "@/lib/server/jwt";
import { repository } from "@/lib/server/db";
import type { User } from "@/lib/types";

export const SESSION_COOKIE = "academy_session";

function sessionTokenFromRequest(request: NextRequest): string | null {
  const authorization = request.headers.get("authorization");
  if (authorization?.toLowerCase().startsWith("bearer ")) {
    return authorization.slice(7).trim() || null;
  }
  return request.cookies.get(SESSION_COOKIE)?.value ?? null;
}

/** Возвращает пользователя по JWT из cookie или Authorization: Bearer. */
export async function getRequestUser(request: NextRequest): Promise<User | null> {
  const token = sessionTokenFromRequest(request);
  if (!token) return null;
  const payload = verifySessionToken(token);
  if (!payload) return null;
  return repository.getUserById(payload.userId);
}

export async function requireUser(request: NextRequest): Promise<User> {
  const user = await getRequestUser(request);
  if (!user) throw unauthorized();
  return user;
}

export async function requireAdmin(request: NextRequest): Promise<User> {
  const user = await requireUser(request);
  if (user.role !== "admin") throw forbidden("Действие доступно только администратору.");
  return user;
}

export function setSessionCookie(
  response: NextResponse,
  token: string,
  expiresAtSeconds: number,
): void {
  const maxAge = getSessionTtlDays() * 24 * 60 * 60;
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSessionCookieSecure(),
    path: "/",
    maxAge,
    expires: new Date(expiresAtSeconds * 1000),
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isSessionCookieSecure(),
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
}

export function assertInternalApiKey(request: NextRequest): void {
  const expected = getInternalApiKey();
  const provided = request.headers.get("x-internal-api-key");
  if (!provided) {
    throw new ApiError(401, "INVALID_API_KEY", "Неверный X-Internal-Api-Key.");
  }
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  const equal = a.length === b.length && timingSafeEqual(a, b);
  if (!equal) {
    throw new ApiError(401, "INVALID_API_KEY", "Неверный X-Internal-Api-Key.");
  }
}
