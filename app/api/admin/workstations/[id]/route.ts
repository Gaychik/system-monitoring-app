import type { NextRequest } from "next/server";
import { ApiError } from "@/lib/server/errors";
import { handleRouteError, ok, readJsonObject } from "@/lib/server/http";
import { repository } from "@/lib/server/db";
import { requireAdmin } from "@/lib/server/session";
import {
  mergeWorkstationUpdate,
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
    const workstationId = parsePositiveId(
      id,
      "WORKSTATION_NOT_FOUND",
      "Компьютер не найден.",
    );
    const current = await repository.getWorkstation(workstationId);
    if (!current) {
      throw new ApiError(404, "WORKSTATION_NOT_FOUND", "Компьютер не найден.");
    }
    const body = await readJsonObject(request);
    const workstation = await repository.updateWorkstation(
      workstationId,
      mergeWorkstationUpdate(current, body),
    );
    return ok(workstation, 200, { "Cache-Control": "no-store" });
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
    const workstationId = parsePositiveId(
      id,
      "WORKSTATION_NOT_FOUND",
      "Компьютер не найден.",
    );
    const result = await repository.deleteWorkstation(workstationId);
    return ok(result, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}
