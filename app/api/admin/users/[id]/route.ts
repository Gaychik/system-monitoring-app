import type { NextRequest } from "next/server";
import { handleRouteError, ok, readJsonObject } from "@/lib/server/http";
import { repository } from "@/lib/server/db";
import { requireAdmin } from "@/lib/server/session";
import {
  parsePositiveId,
  parseUserRole,
} from "@/lib/server/services/admin";

export const runtime = "nodejs";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    const userId = parsePositiveId(id, "NOT_FOUND", "Пользователь не найден.");
    const body = await readJsonObject(request);
    const user = await repository.updateUserRole(userId, parseUserRole(body.role));
    return ok(user, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}
