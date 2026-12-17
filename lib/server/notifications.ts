import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { Ticket } from "@/lib/types";
import {
  botNotifyUrls,
  isMockAuthEnabled,
  publicBaseUrl,
} from "@/lib/server/env";
import { resolveDataDir } from "@/lib/server/paths";

export interface BotNotifyPayload {
  ticket_id: number;
  room: { id: number; number: string; floor: number };
  workstations: Array<{ id: number; label: string }>;
  author: {
    first_name: string;
    last_name: string;
    role: string;
    group_name: string | null;
    contact_username: string | null;
  };
  description: string;
  attachments: Array<{ file_url: string; file_type: string }>;
  admin_panel_url: string;
  created_at: string;
}

export function buildBotNotifyPayload(ticket: Ticket, fallbackOrigin?: string): BotNotifyPayload {
  const base = publicBaseUrl(fallbackOrigin);
  const absolute = (url: string) => {
    if (/^https?:\/\//i.test(url)) return url;
    return base ? `${base}${url.startsWith("/") ? "" : "/"}${url}` : url;
  };
  return {
    ticket_id: ticket.id,
    room: {
      id: ticket.room.id,
      number: ticket.room.number,
      floor: ticket.room.floor,
    },
    workstations: ticket.workstations.map((station) => ({
      id: station.id,
      label: station.label,
    })),
    author: {
      first_name: ticket.author.first_name,
      last_name: ticket.author.last_name,
      role: ticket.author.role,
      group_name: ticket.author.group_name,
      contact_username: ticket.author.username,
    },
    description: ticket.description,
    attachments: ticket.attachments.map((attachment) => ({
      file_url: absolute(attachment.file_url),
      file_type: attachment.file_type,
    })),
    admin_panel_url: `${base ?? ""}/admin?ticket=${ticket.id}`,
    created_at: new Date(ticket.created_at).toISOString(),
  };
}

async function postNotify(url: string, payload: BotNotifyPayload, apiKey: string): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "X-Internal-Api-Key": apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) {
      console.warn(`[notify] bot returned HTTP ${response.status}`);
    }
  } catch (error) {
    console.warn(
      "[notify] не удалось отправить уведомление боту:",
      error instanceof Error ? error.name : "unknown",
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Отправляет заявку во все настроенные мессенджер-боты.
 * Ошибки доставки не влияют на создание заявки (требование ТЗ).
 *
 * Локальная заглушка: если URL ботов не заданы и включён MOCK_AUTH_ENABLED,
 * payload складывается в DATA_DIR/mock-notifications.jsonl — удобно смотреть,
 * что именно ушло бы Telegram- и Max-ботам. На проде этот файл не пишется.
 */
export async function notifyBots(payload: BotNotifyPayload): Promise<void> {
  const urls = botNotifyUrls();
  if (urls.length === 0) {
    if (isMockAuthEnabled()) {
      await recordMockNotification(payload);
    }
    return;
  }
  const apiKey = process.env.INTERNAL_API_KEY?.trim();
  if (!apiKey) {
    console.warn("[notify] INTERNAL_API_KEY не задан — уведомления ботам пропущены.");
    return;
  }
  await Promise.allSettled(urls.map((url) => postNotify(url, payload, apiKey)));
}

async function recordMockNotification(payload: BotNotifyPayload): Promise<void> {
  try {
    const dir = resolveDataDir();
    await mkdir(dir, { recursive: true });
    await appendFile(
      path.join(dir, "mock-notifications.jsonl"),
      `${JSON.stringify(payload)}\n`,
      "utf8",
    );
  } catch (error) {
    console.warn(
      "[notify:mock] не удалось записать локальное уведомление:",
      error instanceof Error ? error.message : "unknown",
    );
  }
}
