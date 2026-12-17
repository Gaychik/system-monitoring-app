import { ApiError } from "@/lib/server/errors";

interface Bucket {
  timestamps: number[];
}

const globalStore = globalThis as typeof globalThis & {
  __academySupportRateLimits?: Map<string, Bucket>;
};

function buckets(): Map<string, Bucket> {
  if (!globalStore.__academySupportRateLimits) {
    globalStore.__academySupportRateLimits = new Map();
  }
  return globalStore.__academySupportRateLimits;
}

/**
 * Простой in-memory sliding-window лимитер для одного инстанса Next.js.
 * Для горизонтального масштабирования замените на Redis/БД-лимитер.
 */
export function enforceRateLimit(key: string, limit: number, windowMs: number): void {
  const now = Date.now();
  const store = buckets();
  const bucket = store.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((timestamp) => now - timestamp < windowMs);
  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    throw new ApiError(
      429,
      "RATE_LIMITED",
      `Слишком много запросов. Попробуйте снова через ${retryAfterSeconds} с.`,
    );
  }
  bucket.timestamps.push(now);
  store.set(key, bucket);
}
