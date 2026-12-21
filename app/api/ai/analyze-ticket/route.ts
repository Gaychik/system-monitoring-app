import type { NextRequest } from "next/server";
import { ApiError, badRequest } from "@/lib/server/errors";
import { handleRouteError, readJsonObject } from "@/lib/server/http";
import { repository } from "@/lib/server/db";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { requireUser } from "@/lib/server/session";
import { analyzeTicket } from "@/lib/ai";
import type { Workstation } from "@/lib/types";

export const runtime = "nodejs";

function positiveInt(value: unknown, field: string): number {
  const parsed =
    typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof parsed !== "number" || !Number.isSafeInteger(parsed) || parsed <= 0) {
    throw badRequest(`Некорректный ${field}.`);
  }
  return parsed;
}

/**
 * Успешный ответ — ровно JSON-объект из ТЗ (страницы 11–12):
 * { action, advice_title, advice_steps, formatted_ticket: { summary, priority } }.
 * Ошибки — в едином формате success:false / error.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request);
    enforceRateLimit(`ai:${user.id}`, 30, 60_000);
    const body = await readJsonObject(request);
    const roomId = positiveInt(body.room_id, "room_id");
    const room = await repository.getRoom(roomId);
    if (!room) {
      throw new ApiError(404, "ROOM_NOT_FOUND", "Аудитория не найдена.");
    }
    if (
      body.workstation_ids !== undefined &&
      body.workstation_ids !== null &&
      !Array.isArray(body.workstation_ids)
    ) {
      throw badRequest("workstation_ids должен быть массивом чисел.");
    }
    const rawIds = Array.isArray(body.workstation_ids) ? body.workstation_ids : [];
    const workstationIds: number[] = [];
    for (const item of rawIds) {
      workstationIds.push(positiveInt(item, "workstation_id"));
    }
    const uniqueIds = [...new Set(workstationIds)];
    const byId = new Map<number, Workstation>(
      room.workstations.map((station) => [station.id, station]),
    );
    for (const id of uniqueIds) {
      if (!byId.has(id)) {
        throw new ApiError(
          400,
          "WORKSTATION_NOT_FOUND",
          `Компьютер #${id} не относится к аудитории ${room.number}.`,
        );
      }
    }
    if (typeof body.raw_description !== "string") {
      throw badRequest("Опишите проблему в raw_description.");
    }
    const description = body.raw_description.trim();
    if (!description) throw badRequest("Опишите проблему.");
    if (description.length > 2000) {
      throw badRequest("Описание не должно превышать 2000 символов.");
    }

    const analysis = await analyzeTicket({
      room: { id: room.id, number: room.number },
      workstations: uniqueIds
        .map((id) => byId.get(id))
        .filter((station): station is Workstation => Boolean(station))
        .map((station) => ({
          id: station.id,
          label: station.label,
          api_url: station.api_url,
          specs: station.specs,
        })),
      raw_description: description,
    });
    return Response.json(analysis, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
