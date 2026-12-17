import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { resolveDataDir } from "@/lib/server/paths";
import { buildSeedDatabase } from "@/lib/server/db/seed";
import { deriveWorkstationStatus, isTicketOpen } from "@/lib/domain/status";
import type { MockDatabase } from "@/lib/server/db/types";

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
    if (parsed.schema_version === 1) {
      // Миграция локальной БД со старой версии: добавляем комнаты, ПК и настройки,
      // сохраняя пользователей, заявки и историю. Пользовательские правки комнат
      // в версии 1 не существовали, поэтому берём сид из конфигов.
      const seed = buildSeedDatabase();
      const existingTickets = parsed.tickets!;
      data = {
        schema_version: 2,
        seed_version: 2,
        created_at: parsed.created_at ?? seed.created_at,
        users: parsed.users!,
        auth_tokens: parsed.auth_tokens!,
        rooms: seed.rooms,
        workstations: seed.workstations.map((station) => {
          const priorities = existingTickets
            .filter(
              (ticket) =>
                isTicketOpen(ticket.status) &&
                ticket.workstation_ids.includes(station.id),
            )
            .map((ticket) => ticket.priority);
          return { ...station, status: deriveWorkstationStatus(priorities) };
        }),
        tickets: existingTickets,
        attachments: parsed.attachments!,
        prevented_tickets: parsed.prevented_tickets!,
        settings: seed.settings,
      };
      await persist(data, filePath);
    } else if (
      parsed.schema_version !== 2 ||
      !Array.isArray(parsed.rooms) ||
      !Array.isArray(parsed.workstations) ||
      typeof parsed.settings !== "object" ||
      parsed.settings === null
    ) {
      throw new Error(
        `Формат локальной БД не поддерживается: ${filePath}. Удалите каталог .data и перезапустите сервер.`,
      );
    } else {
      data = parsed as MockDatabase;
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
