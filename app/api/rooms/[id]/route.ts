import { ApiError } from "@/lib/server/errors";
import { handleRouteError, ok } from "@/lib/server/http";
import { repository } from "@/lib/server/db";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!/^\d+$/.test(id)) {
      throw new ApiError(404, "ROOM_NOT_FOUND", "Аудитория не найдена.");
    }
    const room = await repository.getRoom(Number(id));
    if (!room) {
      throw new ApiError(404, "ROOM_NOT_FOUND", "Аудитория не найдена.");
    }
    return ok(room, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}
