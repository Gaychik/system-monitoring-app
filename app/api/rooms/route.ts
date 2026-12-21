import { handleRouteError, ok } from "@/lib/server/http";
import { repository } from "@/lib/server/db";

export const runtime = "nodejs";

/** Публичное чтение карты: только агрегированные статусы, без заявок и авторов. */
export async function GET() {
  try {
    const rooms = await repository.listRooms();
    const meta = {
      total: rooms.length,
      green: rooms.filter((room) => room.status_color === "green").length,
      yellow: rooms.filter((room) => room.status_color === "yellow").length,
      red: rooms.filter((room) => room.status_color === "red").length,
      open_tickets: rooms.reduce((sum, room) => sum + room.open_tickets_count, 0),
    };
    return ok({ rooms, meta }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}
