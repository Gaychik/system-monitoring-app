import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { getJwtSecret, getSessionTtlDays } from "@/lib/server/env";

const ISSUER = "academy-support";
const AUDIENCE = "academy-support-web";

interface SessionPayload {
  sub: string;
  iat: number;
  exp: number;
  iss: string;
  aud: string;
  jti: string;
}

function encode(value: object): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function sign(data: string): string {
  return createHmac("sha256", getJwtSecret()).update(data).digest("base64url");
}

export function createSessionToken(userId: number, now = Date.now()): {
  token: string;
  expiresAt: number;
} {
  const ttlSeconds = getSessionTtlDays() * 24 * 60 * 60;
  const issuedAt = Math.floor(now / 1000);
  const expiresAt = issuedAt + ttlSeconds;
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    sub: String(userId),
    iat: issuedAt,
    exp: expiresAt,
    iss: ISSUER,
    aud: AUDIENCE,
    jti: randomUUID(),
  } satisfies SessionPayload);
  const data = `${header}.${payload}`;
  return { token: `${data}.${sign(data)}`, expiresAt };
}

export function verifySessionToken(token: string): { userId: number } | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, payload, signature] = parts;
    if (!header || !payload || !signature) return null;
    const expected = sign(`${header}.${payload}`);
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

    const parsedHeader = JSON.parse(Buffer.from(header, "base64url").toString("utf8")) as {
      alg?: string;
    };
    if (parsedHeader.alg !== "HS256") return null;

    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<SessionPayload>;
    if (parsed.iss !== ISSUER || parsed.aud !== AUDIENCE) return null;
    const now = Math.floor(Date.now() / 1000);
    if (typeof parsed.exp !== "number" || parsed.exp <= now) return null;
    const userId = Number(parsed.sub);
    if (!Number.isInteger(userId) || userId <= 0) return null;
    return { userId };
  } catch {
    return null;
  }
}
