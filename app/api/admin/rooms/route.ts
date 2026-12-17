import type { NextRequest } from "next/server";
import { handleRouteError, ok, readJsonObject } from "@/lib/server/http";
import { repository } from "@/lib/server/db";
import { requireAdmin } from "@/lib/server/session";
import { parseRoomCreate } from "@/lib/server/services/admin";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    await requireAdmin(request);
    const body = await readJsonObject(request);
    const room = await repository.createRoom(parseRoomCreate(body));
    return ok(room, 201, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}
