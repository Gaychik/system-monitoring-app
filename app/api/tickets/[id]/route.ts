import type { NextRequest } from "next/server";
import { ApiError, forbidden } from "@/lib/server/errors";
import { handleRouteError, ok, readJsonObject } from "@/lib/server/http";
import { repository } from "@/lib/server/db";
import {
  deleteTicket,
  parseTicketId,
  updateTicketStatus,
} from "@/lib/server/services/tickets";
import { requireAdmin, requireUser } from "@/lib/server/session";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser(request);
    const { id } = await context.params;
    const ticketId = parseTicketId(id);
    const ticket = await repository.getTicket(ticketId);
    if (!ticket) {
      throw new ApiError(404, "TICKET_NOT_FOUND", "Заявка не найдена.");
    }
    if (user.role !== "admin" && ticket.author_id !== user.id) {
      throw forbidden("Нет доступа к этой заявке.");
    }
    return ok(ticket, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    const ticketId = parseTicketId(id);
    const body = await readJsonObject(request);
    const result = await updateTicketStatus(ticketId, body.status);
    return ok(result, 200, { "Cache-Control": "no-store" });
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
    const ticketId = parseTicketId(id);
    const result = await deleteTicket(ticketId);
    return ok(result, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}
