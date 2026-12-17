import type { NextRequest } from "next/server";
import { handleRouteError, ok, readJsonObject } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { recordPreventedTicket } from "@/lib/server/services/tickets";

export const runtime = "nodejs";

/**
 * Фиксирует предотвращённую заявку, когда пользователь решил проблему
 * по совету ИИ и нажал «Проблема решена». Запись в tickets не создаётся.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request);
    const body = await readJsonObject(request);
    const record = await recordPreventedTicket(user, body);
    return ok(record, 201, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}
