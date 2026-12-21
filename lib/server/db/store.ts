import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { resolveDataDir } from "@/lib/server/paths";
import { ROOM_LAYOUTS } from "@/config/floorplan";
import { buildSeedDatabase } from "@/lib/server/db/seed";
import { deriveWorkstationStatus, isTicketOpen } from "@/lib/domain/status";
import type { MockDatabase } from "@/lib/server/db/types";

const CURRENT_SCHEMA_VERSION = 3;
const CURRENT_SEED_VERSION = 7;

function remapWorkstationIds(
  ids: number[],
  roomId: number,
  workstations: MockDatabase["workstations"],
): number[] {
  const roomStations = workstations.filter((station) => station.room_id === roomId);
  const allowed = new Set(roomStations.map((station) => station.id));
  const filtered = [...new Set(ids.filter((id) => allowed.has(id)))];
  // Заявка на всю аудиторию (пустой список) остаётся пустой.
  if (ids.length === 0) return [];
  if (filtered.length > 0) return filtered;
  // После переезда сида старые id ПК могли исчезнуть: привязываем к первому ПК комнаты,
  // чтобы не потерять историю заявки. Для пустой аудитории оставляем без ПК.
  return roomStations.length > 0 ? [roomStations[0]!.id] : [];
}

function applyDerivedStatuses(
  tickets: MockDatabase["tickets"],
  workstations: MockDatabase["workstations"],
): MockDatabase["workstations"] {
  const priorities = new Map<number, Array<MockDatabase["tickets"][number]["priority"]>>();
  for (const ticket of tickets) {
    if (!isTicketOpen(ticket.status)) continue;
    for (const stationId of ticket.workstation_ids) {
      const list = priorities.get(stationId) ?? [];
      list.push(ticket.priority);
      priorities.set(stationId, list);
    }
  }
  return workstations.map((station) => ({
    ...station,
    status: deriveWorkstationStatus(priorities.get(station.id) ?? []),
  }));
}

interface StoreState {
  data: MockDatabase | null;
  queue: Promise<void>;
  filePath: string | null;
}

const globalStore = globalThis as typeof globalThis & {
  __academySupportStore?: StoreState;
};

function state(): StoreState {
  if (!globalStore.__academySupportStore) {
    globalStore.__academySupportStore = {
      data: null,
      queue: Promise.resolve(),
      filePath: null,
    };
  }
  return globalStore.__academySupportStore;
}

export function getMockDbPath(): string {
  return path.join(resolveDataDir(), "mock-db.json");
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const current = state();
  const run = current.queue.then(task, task);
  current.queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function persist(db: MockDatabase, filePath: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const json = `${JSON.stringify(db, null, 2)}\n`;
  const tempPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(tempPath, json, "utf8");
  try {
    await rename(tempPath, filePath);
  } catch {
    // На Windows rename может не перезаписать существующий файл.
    await writeFile(filePath, json, "utf8");
    try {
      await import("node:fs/promises").then((fs) => fs.unlink(tempPath));
    } catch {
      // Временный файл не критичен.
    }
  }
}

async function ensureLoaded(): Promise<MockDatabase> {
  const current = state();
  const filePath = getMockDbPath();
  if (current.data && current.filePath === filePath) return current.data;

  await mkdir(path.dirname(filePath), { recursive: true });
  let data: MockDatabase;
  if (existsSync(filePath)) {
    const raw = await readFile(filePath, "utf8");
    let parsed: Partial<MockDatabase> & { schema_version?: number };
    try {
      parsed = JSON.parse(raw) as Partial<MockDatabase> & { schema_version?: number };
    } catch {
      throw new Error(
        `Файл локальной БД повреждён: ${filePath}. Удалите каталог .data и перезапустите сервер.`,
      );
    }
    if (
      !parsed ||
      !Array.isArray(parsed.users) ||
      !Array.isArray(parsed.tickets) ||
      !Array.isArray(parsed.auth_tokens) ||
      !Array.isArray(parsed.attachments) ||
      !Array.isArray(parsed.prevented_tickets)
    ) {
      throw new Error(
        `Формат локальной БД не поддерживается: ${filePath}. Удалите каталог .data и перезапустите сервер.`,
      );
    }
    const schema = parsed.schema_version;
    const hasSeededShape =
      Array.isArray(parsed.rooms) &&
      Array.isArray(parsed.workstations) &&
      typeof parsed.settings === "object" &&
      parsed.settings !== null;
    const needsReseed = schema === 1 || (schema === 2 && parsed.seed_version !== CURRENT_SEED_VERSION);

    if (needsReseed) {
      // Миграция локальной БД на новый сид (3-й этаж, 16 аудиторий, 211 ПК):
      // пользователи, заявки и подтопленные статусы сохраняются, комнаты и ПК
      // пересоздаются из конфигов. Старые ссылки ПК, которых больше нет в
      // комнате, привязываются к первому ПК этой комнаты, чтобы не потерять
      // историю заявок.
      const seed = buildSeedDatabase();
      const roomIds = new Set(seed.rooms.map((room) => room.id));
      const existingTickets = parsed.tickets!.map((ticket) => {
        const roomId = roomIds.has(ticket.room_id) ? ticket.room_id : seed.rooms[0]?.id ?? 1;
        return {
          ...ticket,
          room_id: roomId,
          workstation_ids: remapWorkstationIds(
            ticket.workstation_ids,
            roomId,
            seed.workstations,
          ),
        };
      });
      const preventedTickets = parsed.prevented_tickets!.map((record) => {
        const roomId = roomIds.has(record.room_id) ? record.room_id : seed.rooms[0]?.id ?? 1;
        return {
          ...record,
          room_id: roomId,
          workstation_ids: remapWorkstationIds(
            record.workstation_ids,
            roomId,
            seed.workstations,
          ),
        };
      });
      data = {
        schema_version: CURRENT_SCHEMA_VERSION,
        seed_version: CURRENT_SEED_VERSION,
        created_at: parsed.created_at ?? seed.created_at,
        users: parsed.users!,
        auth_tokens: parsed.auth_tokens!,
        rooms: seed.rooms,
        workstations: applyDerivedStatuses(existingTickets, seed.workstations),
        tickets: existingTickets,
        attachments: parsed.attachments!,
        prevented_tickets: preventedTickets,
        settings: schema === 1 ? seed.settings : parsed.settings!,
      };
      await persist(data, filePath);
    } else if (
      (schema !== 2 && schema !== 3) ||
      !hasSeededShape
    ) {
      throw new Error(
        `Формат локальной БД не поддерживается: ${filePath}. Удалите каталог .data и перезапустите сервер.`,
      );
    } else {
      data = parsed as MockDatabase;
      // Аддитивные поля могли отсутствовать в БД, созданной до обновления.
      let changed = false;
      for (const room of data.rooms) {
        if (typeof room.brand_color_1 !== "string" || !room.brand_color_1) {
          room.brand_color_1 = "#e6e1d8";
          changed = true;
        }
        if (room.brand_color_2 !== null && typeof room.brand_color_2 !== "string") {
          room.brand_color_2 = null;
          changed = true;
        }
      }
      // Seed 4: обновлённая просторная геометрия 3-го этажа. Сохраняем
      // пользовательские правки названий/цветов/ПК, но подтягиваем координаты
      // комнат из актуального конфига, чтобы карта не осталась на старой схеме.
      if (parsed.seed_version !== CURRENT_SEED_VERSION) {
        const layouts = new Map(ROOM_LAYOUTS.map((layout) => [layout.id, layout]));
        for (const room of data.rooms) {
          const layout = layouts.get(room.id);
          if (layout) {
            room.svg_coords = { ...layout.svg_coords };
            changed = true;
          }
        }
        // В Конференц-зале (10) и Переговорной (14) нет преподавательского ПК.
        for (const station of data.workstations) {
          if (
            (station.room_id === 10 || station.room_id === 14) &&
            station.specs?.notes?.includes("преподавател")
          ) {
            station.specs = {
              ...station.specs,
              notes: "Конференц-зал, проектор подключён к системе.",
            };
            changed = true;
          }
        }
        data.seed_version = CURRENT_SEED_VERSION;
        changed = true;
      }
      if (changed) await persist(data, filePath);
    }
  } else {
    data = buildSeedDatabase();
    await persist(data, filePath);
  }
  current.data = data;
  current.filePath = filePath;
  return data;
}

/** Чтение из локальной БД. Колбэк не должен изменять данные. */
export function readDb<T>(fn: (db: MockDatabase) => T | Promise<T>): Promise<T> {
  return enqueue(async () => {
    const db = await ensureLoaded();
    return fn(db);
  });
}

/**
 * Запись в локальную БД. Изменения применяются к копии и фиксируются только
 * после успешного завершения колбэка — так исключаются полузаписанные состояния.
 */
export function writeDb<T>(fn: (db: MockDatabase) => T | Promise<T>): Promise<T> {
  return enqueue(async () => {
    const current = await ensureLoaded();
    const draft = structuredClone(current);
    const result = await fn(draft);
    const filePath = getMockDbPath();
    await persist(draft, filePath);
    const store = state();
    store.data = draft;
    store.filePath = filePath;
    return result;
  });
}
