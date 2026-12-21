import type { NextRequest } from "next/server";
import { handleRouteError, ok } from "@/lib/server/http";
import { repository } from "@/lib/server/db";
import { requireAdmin } from "@/lib/server/session";
import { parseStatsDays } from "@/lib/server/services/admin";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const days = parseStatsDays(request.nextUrl.searchParams.get("days"));
    const stats = await repository.getAdminStats(days);
    return ok(stats, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}
