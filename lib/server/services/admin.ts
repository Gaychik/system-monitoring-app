import { ROOM_ICONS } from "@/config/floorplan";
import { SPECS_PROFILE_IDS } from "@/config/workstations";
import type { ApiErrorCode } from "@/lib/types";
import type {
  RoomIcon,
  RoomInput,
  RoomSummary,
  SpecsProfileId,
  SvgCoords,
  SystemSettings,
  UserRole,
  Workstation,
  WorkstationCreateInput,
  WorkstationLayoutUpdate,
  WorkstationStatus,
  WorkstationUpdateInput,
} from "@/lib/types";
import { ApiError, badRequest } from "@/lib/server/errors";

const WORKSTATION_STATUSES: readonly WorkstationStatus[] = ["ok", "warning", "broken"];
const USER_ROLES: readonly UserRole[] = ["student", "teacher", "admin"];
const DEFAULT_BRAND_COLOR_1 = "#e6e1d8";
const DEFAULT_BRAND_COLOR_2 = "#cfc9bd";
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const API_HOST_PATTERN =
  /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}|[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?)(?::\d{1,5})?$/;

function asObject(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw badRequest(`${field} должен быть объектом.`);
  }
  return value as Record<string, unknown>;
}

function toNumber(value: unknown, field: string): number {
  const parsed =
    typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof parsed !== "number" || !Number.isFinite(parsed)) {
    throw badRequest(`Поле ${field} должно быть числом.`);
  }
  return parsed;
}

function intField(
  value: unknown,
  field: string,
  min: number,
  max: number,
): number {
  const parsed = toNumber(value, field);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw badRequest(`Поле ${field} должно быть целым числом от ${min} до ${max}.`);
  }
  return parsed;
}

function numberField(value: unknown, field: string): number {
  const parsed = toNumber(value, field);
  if (parsed < 0 || parsed > 100) {
    throw badRequest(`Поле ${field} должно быть в диапазоне от 0 до 100.`);
  }
  return Math.round(parsed * 100) / 100;
}

function requiredText(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== "string") throw badRequest(`Поле ${field} должно быть строкой.`);
  const trimmed = value.trim();
  if (!trimmed) throw badRequest(`Поле ${field} не может быть пустым.`);
  if (trimmed.length > maxLength) {
    throw badRequest(`Поле ${field} не должно превышать ${maxLength} символов.`);
  }
  return trimmed;
}

function boolField(value: unknown, field: string): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  throw badRequest(`Поле ${field} должно быть true или false.`);
}

function enumField<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw badRequest(`Недопустимое значение поля ${field}.`);
  }
  return value as T;
}

function parseCoords(value: unknown): SvgCoords {
  const coords = asObject(value, "svg_coords");
  const x = numberField(coords.x, "svg_coords.x");
  const y = numberField(coords.y, "svg_coords.y");
  const w = numberField(coords.w, "svg_coords.w");
  const h = numberField(coords.h, "svg_coords.h");
  if (w <= 0 || h <= 0) {
    throw badRequest("Ширина и высота аудитории на схеме должны быть больше нуля.");
  }
  if (x + w > 100.01 || y + h > 100.01) {
    throw badRequest("Аудитория выходит за границы схемы: x + w и y + h не должны превышать 100.");
  }
  return { x, y, w, h };
}

function nullableThreshold(value: unknown, field: string): number | null {
  if (value === null || value === undefined || value === "") return null;
  return intField(value, field, 1, 100);
}

function assertThresholdOrder(yellow: number | null, red: number | null): void {
  if (yellow !== null && red !== null && yellow > red) {
    throw badRequest("Порог жёлтого не может быть больше порога красного.");
  }
}

function parseIcon(value: unknown): RoomIcon {
  return enumField(value, ROOM_ICONS, "icon");
}

function parseBrandColor(value: unknown, field: string): string {
  if (typeof value !== "string" || !HEX_COLOR_PATTERN.test(value.trim())) {
    throw badRequest(`${field} должен быть цветом в формате #RRGGBB.`);
  }
  return value.trim().toLowerCase();
}

function parseBrandColorOrNull(value: unknown, field: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  return parseBrandColor(value, field);
}

function parseSpecsProfile(value: unknown): SpecsProfileId {
  return enumField(value, SPECS_PROFILE_IDS, "specs_profile");
}

export function parsePositiveId(
  raw: string,
  code: ApiErrorCode,
  message: string,
): number {
  if (!/^\d+$/.test(raw)) throw new ApiError(404, code, message);
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) throw new ApiError(404, code, message);
  return id;
}

export function parseRoomCreate(body: Record<string, unknown>): RoomInput {
  const yellow = nullableThreshold(body.yellow_threshold, "yellow_threshold");
  const red = nullableThreshold(body.red_threshold, "red_threshold");
  assertThresholdOrder(yellow, red);
  return {
    number: requiredText(body.number, "number", 20),
    title: requiredText(body.title, "title", 100),
    floor: intField(body.floor, "floor", 1, 30),
    icon: parseIcon(body.icon),
    specs_profile:
      body.specs_profile === undefined
        ? "informatics"
        : parseSpecsProfile(body.specs_profile),
    brand_color_1:
      body.brand_color_1 === undefined
        ? DEFAULT_BRAND_COLOR_1
        : parseBrandColor(body.brand_color_1, "brand_color_1"),
    brand_color_2:
      body.brand_color_2 === undefined
        ? DEFAULT_BRAND_COLOR_2
        : parseBrandColorOrNull(body.brand_color_2, "brand_color_2"),
    svg_coords: parseCoords(body.svg_coords),
    yellow_threshold: yellow,
    red_threshold: red,
  };
}

export function mergeRoomUpdate(
  current: RoomSummary,
  body: Record<string, unknown>,
): RoomInput {
  const next: RoomInput = {
    number:
      body.number === undefined
        ? current.number
        : requiredText(body.number, "number", 20),
    title:
      body.title === undefined
        ? current.title
        : requiredText(body.title, "title", 100),
    floor:
      body.floor === undefined ? current.floor : intField(body.floor, "floor", 1, 30),
    icon: body.icon === undefined ? current.icon : parseIcon(body.icon),
    specs_profile:
      body.specs_profile === undefined
        ? current.specs_profile
        : parseSpecsProfile(body.specs_profile),
    brand_color_1:
      body.brand_color_1 === undefined
        ? current.brand_color_1
        : parseBrandColor(body.brand_color_1, "brand_color_1"),
    brand_color_2:
      body.brand_color_2 === undefined
        ? current.brand_color_2
        : parseBrandColorOrNull(body.brand_color_2, "brand_color_2"),
    svg_coords:
      body.svg_coords === undefined
        ? { ...current.svg_coords }
        : parseCoords(body.svg_coords),
    yellow_threshold:
      body.yellow_threshold === undefined
        ? current.yellow_threshold
        : nullableThreshold(body.yellow_threshold, "yellow_threshold"),
    red_threshold:
      body.red_threshold === undefined
        ? current.red_threshold
        : nullableThreshold(body.red_threshold, "red_threshold"),
  };
  assertThresholdOrder(next.yellow_threshold, next.red_threshold);
  return next;
}

function parseStatus(value: unknown): WorkstationStatus {
  return enumField(value, WORKSTATION_STATUSES, "status");
}

function parseApiUrl(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw badRequest("api_url должен быть строкой или null.");
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 255) {
    throw badRequest("api_url не должен превышать 255 символов.");
  }
  if (/[\s<>"']/.test(trimmed)) {
    throw badRequest("api_url содержит недопустимые символы.");
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      if (!url.hostname) throw new Error("empty host");
    } catch {
      throw badRequest("Укажите корректный HTTP(S)-адрес или IP-адрес ПК.");
    }
    return trimmed;
  }
  if (!API_HOST_PATTERN.test(trimmed)) {
    throw badRequest("Укажите URL (http://...), IP-адрес или host:port.");
  }
  return trimmed;
}

export function parseWorkstationCreate(
  body: Record<string, unknown>,
): WorkstationCreateInput {
  return {
    room_id: intField(body.room_id, "room_id", 1, Number.MAX_SAFE_INTEGER),
    label: requiredText(body.label, "label", 40),
    pos_x: numberField(body.pos_x, "pos_x"),
    pos_y: numberField(body.pos_y, "pos_y"),
    status:
      body.status === undefined ? "ok" : parseStatus(body.status),
    api_url: parseApiUrl(body.api_url),
  };
}

export function mergeWorkstationUpdate(
  current: Workstation,
  body: Record<string, unknown>,
): WorkstationUpdateInput {
  const next: WorkstationUpdateInput = {};
  if (body.label !== undefined) next.label = requiredText(body.label, "label", 40);
  if (body.pos_x !== undefined) next.pos_x = numberField(body.pos_x, "pos_x");
  if (body.pos_y !== undefined) next.pos_y = numberField(body.pos_y, "pos_y");
  if (body.status !== undefined) next.status = parseStatus(body.status);
  if (body.api_url !== undefined) next.api_url = parseApiUrl(body.api_url);
  return next;
}

export function parseWorkstationLayoutUpdates(
  body: Record<string, unknown>,
): WorkstationLayoutUpdate[] {
  if (!Array.isArray(body.updates) || body.updates.length === 0) {
    throw badRequest("Передайте массив updates с изменениями ПК.");
  }
  if (body.updates.length > 500) {
    throw badRequest("За один запрос можно сохранить не более 500 ПК.");
  }
  const seen = new Set<number>();
  return body.updates.map((item, index) => {
    const raw = asObject(item, `updates[${index}]`);
    const id = intField(raw.id, `updates[${index}].id`, 1, Number.MAX_SAFE_INTEGER);
    if (seen.has(id)) {
      throw badRequest(`Компьютер #${id} указан в updates несколько раз.`);
    }
    seen.add(id);
    const update: WorkstationLayoutUpdate = { id };
    if (raw.label !== undefined) {
      update.label = requiredText(raw.label, `updates[${index}].label`, 40);
    }
    if (raw.pos_x !== undefined) {
      update.pos_x = numberField(raw.pos_x, `updates[${index}].pos_x`);
    }
    if (raw.pos_y !== undefined) {
      update.pos_y = numberField(raw.pos_y, `updates[${index}].pos_y`);
    }
    if (
      update.label === undefined &&
      update.pos_x === undefined &&
      update.pos_y === undefined
    ) {
      throw badRequest(`Для ПК #${id} не передано ни одного изменения.`);
    }
    return update;
  });
}

export function parseUserRole(value: unknown): UserRole {
  return enumField(value, USER_ROLES, "role");
}

export function mergeSettingsUpdate(
  current: SystemSettings,
  body: Record<string, unknown>,
): SystemSettings {
  const next = structuredClone(current);
  if (body.room_color !== undefined) {
    const raw = asObject(body.room_color, "room_color");
    if (raw.yellow_threshold !== undefined) {
      next.room_color.yellow_threshold = intField(
        raw.yellow_threshold,
        "room_color.yellow_threshold",
        1,
        100,
      );
    }
    if (raw.red_threshold !== undefined) {
      next.room_color.red_threshold = intField(
        raw.red_threshold,
        "room_color.red_threshold",
        1,
        100,
      );
    }
    if (raw.critical_forces_red !== undefined) {
      next.room_color.critical_forces_red = boolField(
        raw.critical_forces_red,
        "room_color.critical_forces_red",
      );
    }
    if (next.room_color.yellow_threshold > next.room_color.red_threshold) {
      throw badRequest("Порог жёлтого не может быть больше порога красного.");
    }
  }
  if (body.ai_analysis_enabled !== undefined) {
    next.ai_analysis_enabled = boolField(
      body.ai_analysis_enabled,
      "ai_analysis_enabled",
    );
  }
  if (body.map_refresh_seconds !== undefined) {
    next.map_refresh_seconds = intField(
      body.map_refresh_seconds,
      "map_refresh_seconds",
      10,
      600,
    );
  }
  return next;
}

export function parseStatsDays(raw: string | null): number {
  if (!raw) return 14;
  if (!/^\d+$/.test(raw)) throw badRequest("days должен быть целым числом.");
  const days = Number(raw);
  if (!Number.isSafeInteger(days) || days < 1 || days > 90) {
    throw badRequest("days должен быть от 1 до 90.");
  }
  return days;
}
