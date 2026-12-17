import type { NextRequest } from "next/server";
import { PROJECT_NAME } from "@/lib/branding";
import { handleRouteError, ok, readJsonObject } from "@/lib/server/http";
import { repository, storageKind } from "@/lib/server/db";
import { isMockAuthEnabled } from "@/lib/server/env";
import { requireAdmin } from "@/lib/server/session";
import { mergeSettingsUpdate } from "@/lib/server/services/admin";
import type { AdminSettingsData } from "@/lib/types";

export const runtime = "nodejs";

function systemInfo(): AdminSettingsData["system"] {
  return {
    project_name: PROJECT_NAME,
    storage: storageKind,
    api_url: process.env.API_URL?.trim() || null,
    mock_auth_enabled: isMockAuthEnabled(),
    ai_mode: "mock",
  };
}

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const settings = await repository.getSettings();
    return ok({ settings, system: systemInfo() }, 200, {
      "Cache-Control": "no-store",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await requireAdmin(request);
    const current = await repository.getSettings();
    const body = await readJsonObject(request);
    const updated = await repository.updateSettings(
      mergeSettingsUpdate(current, body),
    );
    return ok(updated, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}
