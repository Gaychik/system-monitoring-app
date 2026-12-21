import type { NextRequest } from "next/server";
import { handleRouteError, ok, readJsonObject } from "@/lib/server/http";
import { repository } from "@/lib/server/db";
import { requireAdmin } from "@/lib/server/session";
import { parseWorkstationCreate } from "@/lib/server/services/admin";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    await requireAdmin(request);
    const body = await readJsonObject(request);
    const input = parseWorkstationCreate(body);
    const workstation = await repository.createWorkstation(input.room_id, input);
    return ok(workstation, 201, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}
