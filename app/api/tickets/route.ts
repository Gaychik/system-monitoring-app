import { after, type NextRequest } from "next/server";
import type { TicketPriority, TicketStatus } from "@/lib/types";
import { ApiError, badRequest } from "@/lib/server/errors";
import { handleRouteError, ok } from "@/lib/server/http";
import { repository } from "@/lib/server/db";
import { requireUser } from "@/lib/server/session";
import { createTicketFromForm } from "@/lib/server/services/tickets";
import { buildBotNotifyPayload, notifyBots } from "@/lib/server/notifications";

export const runtime = "nodejs";

const TICKET_STATUSES: TicketStatus[] = ["new", "in_progress", "resolved"];

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    const { searchParams } = request.nextUrl;
    const scopeMine = user.role !== "admin" || searchParams.get("scope") === "mine";
    const authorId = scopeMine ? user.id : undefined;

    const rawStatuses = [
      ...searchParams.getAll("status"),
      ...searchParams.getAll("status[]"),
    ]
      .flatMap((value) => value.split(","))
      .map((value) => value.trim())
      .filter(Boolean);
    const statuses: TicketStatus[] = [];
    for (const value of rawStatuses) {
      if (!TICKET_STATUSES.includes(value as TicketStatus)) {
        throw badRequest("Недопустимый статус заявки.");
      }
      statuses.push(value as TicketStatus);
    }

    let roomId: number | undefined;
    const rawRoom = searchParams.get("room_id");
    if (rawRoom) {
      if (!/^\d+$/.test(rawRoom)) throw badRequest("Некорректный room_id.");
      roomId = Number(rawRoom);
    }

    let priority: TicketPriority | undefined;
    const rawPriority = searchParams.get("priority");
    if (rawPriority) {
      if (rawPriority !== "normal" && rawPriority !== "critical") {
        throw badRequest("Некорректный priority.");
      }
      priority = rawPriority;
    }

    const search = searchParams.get("search")?.trim().slice(0, 120) || undefined;
    const data = await repository.listTickets({
      author_id: authorId,
      statuses,
      room_id: roomId,
      priority,
      search,
    });
    return ok(data, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    // Важно: проверка авторизации идёт до разбора тела — без сессии всегда 401.
    const user = await requireUser(request);
    const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
    if (!contentType.startsWith("multipart/form-data")) {
      throw new ApiError(
        415,
        "UNSUPPORTED_MEDIA_TYPE",
        "Ожидается multipart/form-data с полями заявки и файлами.",
      );
    }
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw badRequest("Не удалось прочитать multipart/form-data.");
    }
    const result = await createTicketFromForm(user, formData);

    const origin = new URL(request.url).origin;
    const payload = buildBotNotifyPayload(result.ticket, origin);
    after(async () => {
      await notifyBots(payload);
    });

    return ok(result, 201, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}
