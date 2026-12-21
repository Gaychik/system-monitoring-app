import type { NextRequest } from "next/server";
import { handleRouteError, ok, readJsonObject } from "@/lib/server/http";
import { initAuth } from "@/lib/server/services/auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = await readJsonObject(request);
    const data = await initAuth(body.provider ?? "telegram", {
      replaceToken: body.replace_token,
    });
    return ok(data, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}
