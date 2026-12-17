import type { NextRequest } from "next/server";
import { ApiError } from "@/lib/server/errors";
import { handleRouteError, ok, readJsonObject } from "@/lib/server/http";
import { repository } from "@/lib/server/db";
import { requireAdmin } from "@/lib/server/session";
import {
  mergeRoomUpdate,
  parsePositiveId,
} from "@/lib/server/services/admin";

export const runtime = "nodejs";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    const roomId = parsePositiveId(id, "ROOM_NOT_FOUND", "Аудитория не найдена.");
    const current = await repository.getRoom(roomId);
    if (!current) throw new ApiError(404, "ROOM_NOT_FOUND", "Аудитория не найдена.");
    const body = await readJsonObject(request);
    const room = await repository.updateRoom(roomId, mergeRoomUpdate(current, body));
    return ok(room, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    const roomId = parsePositiveId(id, "ROOM_NOT_FOUND", "Аудитория не найдена.");
    const result = await repository.deleteRoom(roomId);
    return ok(result, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}
