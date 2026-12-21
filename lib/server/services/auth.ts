import { randomUUID } from "node:crypto";
import type {
  AuthInitData,
  AuthStatusData,
  Provider,
  SessionUser,
  User,
  UserRole,
} from "@/lib/types";
import {
  adminMessengerIds,
  buildDeepLink,
  isMockAuthEnabled,
} from "@/lib/server/env";
import { ApiError, badRequest } from "@/lib/server/errors";
import { repository } from "@/lib/server/db";
import { toSessionUser } from "@/lib/domain/user";

export const AUTH_TOKEN_TTL_SECONDS = 5 * 60;
/** Минимальный интервал между повторными запросами кода (антиспам). */
export const AUTH_RESEND_COOLDOWN_SECONDS = 30;
/** Сколько времени после истечения токена ещё можно забрать сессию по уже подтверждённому входу. */
export const AUTH_CONFIRMED_SESSION_GRACE_SECONDS = 5 * 60;

export type ProviderInput = Provider | "tg";

export function parseProvider(value: unknown): Provider | null {
  if (value === "telegram" || value === "tg") return "telegram";
  if (value === "max") return "max";
  return null;
}

export function parseProviderStrict(value: unknown): Provider | null {
  return value === "telegram" || value === "max" ? value : null;
}

function normalizeOptionalText(value: unknown, maxLength: number): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw badRequest("Некорректное текстовое поле.");
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) {
    throw badRequest(`Поле не должно превышать ${maxLength} символов.`);
  }
  return trimmed;
}

export function isAdminMessenger(provider: Provider, messengerId: string): boolean {
  return adminMessengerIds(provider).has(messengerId);
}

export interface InitAuthOptions {
  /** Токен, который заменяется при повторной отправке кода. */
  replaceToken?: unknown;
}

export async function initAuth(
  providerInput: unknown,
  options: InitAuthOptions = {},
): Promise<AuthInitData> {
  const provider = parseProvider(providerInput);
  if (!provider) {
    throw badRequest("Укажите provider: telegram или max.");
  }
  const now = new Date();

  let replaceToken: string | null = null;
  if (options.replaceToken !== undefined && options.replaceToken !== null) {
    if (typeof options.replaceToken !== "string") {
      throw badRequest("replace_token должен быть строкой.");
    }
    replaceToken = options.replaceToken.trim() || null;
    if (replaceToken && replaceToken.length > 100) {
      throw badRequest("Некорректный replace_token.");
    }
  }
  if (replaceToken) {
    const previous = await repository.getAuthTokenByToken(replaceToken);
    if (previous) {
      if (previous.provider !== provider) {
        throw new ApiError(
          400,
          "PROVIDER_MISMATCH",
          "Токен выдан для другого мессенджера.",
        );
      }
      if (previous.status === "pending") {
        const ageMs = now.getTime() - new Date(previous.created_at).getTime();
        const cooldownMs = AUTH_RESEND_COOLDOWN_SECONDS * 1000;
        if (ageMs < cooldownMs) {
          const retryAfterSeconds = Math.max(1, Math.ceil((cooldownMs - ageMs) / 1000));
          throw new ApiError(
            429,
            "RATE_LIMITED",
            `Новый код можно отправить через ${retryAfterSeconds} с.`,
          );
        }
      }
      // Старый код/токен перестаёт работать в polling и при подтверждении ботом.
      await repository.invalidateAuthToken(replaceToken);
    }
  }

  const expiresAt = new Date(now.getTime() + AUTH_TOKEN_TTL_SECONDS * 1000);
  const token = randomUUID();
  const created = await repository.createAuthToken({
    token,
    provider,
    expires_at: expiresAt.toISOString(),
    created_at: now.toISOString(),
    now,
  });
  return {
    token: created.token,
    code: created.code,
    provider: created.provider,
    expires_at: created.expires_at,
    expires_in: AUTH_TOKEN_TTL_SECONDS,
    deep_link: buildDeepLink(created.provider, created.token),
    mock_auth_enabled: isMockAuthEnabled(),
  };
}

export interface ConfirmAuthInput {
  token?: unknown;
  provider?: unknown;
  messenger_user_id?: unknown;
  username?: unknown;
  first_name?: unknown;
  last_name?: unknown;
}

export interface ConfirmAuthOptions {
  /** Только для локального мок-бота: разрешить создать админа. */
  new_user_role_override?: UserRole;
}

export async function confirmAuth(
  input: ConfirmAuthInput,
  options: ConfirmAuthOptions = {},
): Promise<{ user: User; is_new_user: boolean }> {
  if (typeof input.token !== "string" || !input.token.trim()) {
    throw badRequest("Укажите token.");
  }
  const token = input.token.trim();
  const provider = parseProviderStrict(input.provider);
  if (!provider) {
    throw badRequest("Укажите provider: telegram или max.");
  }
  if (
    typeof input.messenger_user_id !== "string" ||
    !input.messenger_user_id.trim() ||
    input.messenger_user_id.length > 100
  ) {
    throw badRequest("Укажите messenger_user_id строкой.");
  }
  const messengerId = input.messenger_user_id.trim();
  const username = normalizeOptionalText(input.username, 64)?.replace(/^@/, "") ?? null;
  const firstName = normalizeOptionalText(input.first_name, 80);
  const lastName = normalizeOptionalText(input.last_name, 80);
  if (token.length > 100) throw badRequest("Некорректный token.");

  const role: UserRole =
    options.new_user_role_override === "admin" || isAdminMessenger(provider, messengerId)
      ? "admin"
      : "student";

  const result = await repository.confirmAuth({
    token,
    provider,
    messenger_user_id: messengerId,
    username,
    first_name: firstName,
    last_name: lastName,
    new_user_role: role,
    now: new Date(),
  });
  return result;
}

export async function getAuthStatus(tokenInput: unknown): Promise<{
  data: AuthStatusData;
  user: User | null;
}> {
  if (typeof tokenInput !== "string" || !tokenInput.trim()) {
    throw badRequest("Укажите token.");
  }
  const record = await repository.getAuthTokenByToken(tokenInput.trim());
  if (!record) {
    throw new ApiError(400, "TOKEN_INVALID", "Токен авторизации не найден.");
  }
  const now = Date.now();
  if (record.status === "confirmed") {
    if (
      now >
      new Date(record.expires_at).getTime() +
        AUTH_CONFIRMED_SESSION_GRACE_SECONDS * 1000
    ) {
      return { data: { status: "expired" }, user: null };
    }
    if (record.user_id === null) {
      throw new ApiError(500, "INTERNAL_ERROR", "Токен подтверждён без пользователя.");
    }
    const user = await repository.getUserById(record.user_id);
    if (!user) {
      throw new ApiError(404, "NOT_FOUND", "Пользователь не найден.");
    }
    return { data: { status: "confirmed", user: toSessionUser(user) }, user };
  }
  if (new Date(record.expires_at).getTime() <= now) {
    return { data: { status: "expired" }, user: null };
  }
  return { data: { status: "pending" }, user: null };
}

export async function getUserPublic(userId: number): Promise<SessionUser> {
  const user = await repository.getUserById(userId);
  if (!user) throw new ApiError(404, "NOT_FOUND", "Пользователь не найден.");
  return toSessionUser(user);
}
