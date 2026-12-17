import type { SystemSettings } from "@/lib/types";

/** Значения по умолчанию для локального сида и пустой БД. */
export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  room_color: {
    yellow_threshold: 1,
    red_threshold: 3,
    critical_forces_red: true,
  },
  ai_analysis_enabled: true,
  map_refresh_seconds: 30,
};
