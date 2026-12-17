import { ApiError } from "@/lib/server/errors";

function required(name: string, minLength = 1): string {
  const value = process.env[name]?.trim();
  if (!value || value.length < minLength) {
    throw new ApiError(
      500,
      "CONFIG_ERROR",
      `Не настроена переменная окружения ${name}.`,
    );
  }
  return value;
}

export function getJwtSecret(): string {
  return required("JWT_SECRET", 32);
}

export function getInternalApiKey(): string {
  return required("INTERNAL_API_KEY", 16);
}

export function getDataDir(): string {
  return process.env.DATA_DIR?.trim() || ".data";
}

export function getSessionTtlDays(): number {
  const raw = Number(process.env.SESSION_TTL_DAYS ?? 7);
  if (!Number.isFinite(raw) || raw < 1 || raw > 90) return 7;
  return Math.floor(raw);
}

export function isSessionCookieSecure(): boolean {
  return process.env.SESSION_COOKIE_SECURE?.toLowerCase() === "true";
}

export function isMockAuthEnabled(): boolean {
  return process.env.MOCK_AUTH_ENABLED?.toLowerCase() === "true";
}

export function getAiTimeoutMs(): number {
  const raw = Number(process.env.AI_TIMEOUT_MS ?? 7000);
  if (!Number.isFinite(raw) || raw < 500) return 7000;
  return Math.min(raw, 60000);
}

export function getAiMockDelayMs(): number {
  const raw = Number(process.env.AI_MOCK_DELAY_MS ?? 700);
  if (!Number.isFinite(raw) || raw < 0) return 700;
  return Math.min(raw, 5000);
}

export function getAiMockMode(): "success" | "error" {
  return process.env.AI_MOCK_MODE?.toLowerCase() === "error" ? "error" : "success";
}

export function getDeepLinkTemplate(provider: "telegram" | "max"): string | null {
  const name = provider === "telegram" ? "TELEGRAM_DEEPLINK_TEMPLATE" : "MAX_DEEPLINK_TEMPLATE";
  const value = process.env[name]?.trim();
  return value || null;
}

export function buildDeepLink(provider: "telegram" | "max", token: string): string | null {
  const template = getDeepLinkTemplate(provider);
  if (!template) return null;
  if (template.includes("{token}")) return template.replaceAll("{token}", encodeURIComponent(token));
  const separator = template.includes("?") ? "&" : "?";
  return `${template}${separator}start=${encodeURIComponent(token)}`;
}

export function adminMessengerIds(provider: "telegram" | "max"): Set<string> {
  const name = provider === "telegram" ? "ADMIN_TELEGRAM_IDS" : "ADMIN_MAX_IDS";
  return new Set(
    (process.env[name] ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  );
}

export function botNotifyUrls(): string[] {
  return [process.env.TELEGRAM_BOT_NOTIFY_URL, process.env.MAX_BOT_NOTIFY_URL]
    .map((value) => value?.trim())
    .filter((value): value is string => Boolean(value));
}

export function publicBaseUrl(fallbackOrigin?: string): string | null {
  const configured = process.env.APP_URL?.trim() || process.env.API_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (fallbackOrigin) return fallbackOrigin.replace(/\/+$/, "");
  return null;
}
