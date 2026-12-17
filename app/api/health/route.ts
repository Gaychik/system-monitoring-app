import { handleRouteError, ok } from "@/lib/server/http";

export const runtime = "nodejs";

export async function GET() {
  try {
    return ok({ status: "ok", service: "system-vizor-top" });
  } catch (error) {
    return handleRouteError(error);
  }
}
