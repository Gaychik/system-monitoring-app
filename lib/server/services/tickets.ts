import {
  MAX_PHOTOS,
  MAX_VIDEOS,
  resolveFileType,
} from "@/lib/files/validation";
import type { NewAttachment } from "@/lib/server/db/types";
import { repository } from "@/lib/server/db";
import { ApiError, badRequest } from "@/lib/server/errors";
import {
  persistUploads,
  removeUploadUrls,
  validateUploadedFile,
} from "@/lib/server/uploads";
import type {
  PreventedTicketRecord,
  RoomColor,
  Ticket,
  TicketCreateResult,
  TicketDeleteResult,
  TicketPriority,
  TicketStatus,
  TicketStatusUpdate,
  User,
} from "@/lib/types";

export interface TicketFormDraft {
  room_id: number;
  workstation_ids: number[];
  description: string;
  priority: TicketPriority;
  ai_summary: string | null;
  ai_advice_shown: boolean;
  photos: File[];
  video: File[];
}

function stringField(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" ? value : null;
}

function parseBooleanField(raw: string | null): boolean {
  if (raw === null) return false;
  const value = raw.trim().toLowerCase();
  if (["true", "1", "on", "yes"].includes(value)) return true;
  if (["false", "0", "off", "no", ""].includes(value)) return false;
  throw badRequest("Некорректное значение ai_advice_shown.");
}

function parseIdList(formData: FormData): number[] {
  const rawValues = [
    ...formData.getAll("workstation_ids"),
    ...formData.getAll("workstation_ids[]"),
    ...formData.getAll("workstation_id"),
  ].filter((value): value is string => typeof value === "string");

  const ids: number[] = [];
  for (const rawValue of rawValues) {
    const value = rawValue.trim();
    if (!value) continue;
    if (value.startsWith("[")) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(value);
      } catch {
        throw badRequest("workstation_ids должен быть массивом чисел.");
      }
      if (!Array.isArray(parsed)) {
        throw badRequest("workstation_ids должен быть массивом чисел.");
      }
      for (const item of parsed) {
        if (typeof item !== "number" || !Number.isInteger(item) || item <= 0) {
          throw badRequest("workstation_ids должен содержать положительные целые числа.");
        }
        ids.push(item);
      }
      continue;
    }
    for (const part of value.split(/[,\s]+/)) {
      if (!part) continue;
      if (!/^\d+$/.test(part)) {
        throw badRequest("workstation_ids должен содержать положительные целые числа.");
      }
      const parsed = Number(part);
      if (!Number.isSafeInteger(parsed) || parsed <= 0) {
        throw badRequest("workstation_ids должен содержать положительные целые числа.");
      }
      ids.push(parsed);
    }
  }
  return [...new Set(ids)];
}

const PHOTO_FIELDS = new Set(["photos", "photos[]", "photo", "images", "image"]);
const VIDEO_FIELDS = new Set(["video", "videos", "video[]"]);

function classifyAttachedFiles(formData: FormData): { photos: File[]; video: File[] } {
  const photos: File[] = [];
  const video: File[] = [];

  for (const [rawKey, value] of formData.entries()) {
    if (typeof value === "string") continue;
    const key = rawKey.toLowerCase();
    if (PHOTO_FIELDS.has(key)) {
      photos.push(value);
      continue;
    }
    if (VIDEO_FIELDS.has(key)) {
      video.push(value);
      continue;
    }
    const resolved = resolveFileType({ name: value.name, type: value.type });
    if (resolved?.kind === "image") {
      photos.push(value);
    } else if (resolved?.kind === "video") {
      video.push(value);
    } else {
      throw new ApiError(
        415,
        "FILE_TYPE_NOT_ALLOWED",
        "Можно прикреплять только фото JPG/PNG/WebP и видео MP4/MOV.",
      );
    }
  }

  if (photos.length > MAX_PHOTOS) {
    throw new ApiError(400, "TOO_MANY_FILES", "К заявке можно прикрепить не более 5 фото.");
  }
  if (video.length > MAX_VIDEOS) {
    throw new ApiError(400, "TOO_MANY_FILES", "К заявке можно прикрепить только одно видео.");
  }
  return { photos, video };
}

export function parseTicketFormData(formData: FormData): TicketFormDraft {
  const roomRaw = stringField(formData, "room_id")?.trim();
  if (!roomRaw || !/^\d+$/.test(roomRaw)) {
    throw badRequest("Укажите корректный room_id.");
  }
  const roomId = Number(roomRaw);
  if (!Number.isSafeInteger(roomId) || roomId <= 0) {
    throw badRequest("Укажите корректный room_id.");
  }

  const description = (stringField(formData, "description") ?? "").trim();
  if (!description) throw badRequest("Опишите проблему.");
  if (description.length > 2000) {
    throw badRequest("Описание не должно превышать 2000 символов.");
  }

  const priorityRaw = (
    stringField(formData, "priority") ??
    stringField(formData, "ai_priority") ??
    "normal"
  )
    .trim()
    .toLowerCase();
  if (priorityRaw !== "normal" && priorityRaw !== "critical") {
    throw badRequest("priority должен быть normal или critical.");
  }

  const aiSummaryRaw = stringField(formData, "ai_summary")?.trim() ?? "";
  if (aiSummaryRaw.length > 4000) {
    throw badRequest("ai_summary не должен превышать 4000 символов.");
  }

  const files = classifyAttachedFiles(formData);

  return {
    room_id: roomId,
    workstation_ids: parseIdList(formData),
    description,
    priority: priorityRaw,
    ai_summary: aiSummaryRaw || null,
    ai_advice_shown: parseBooleanField(stringField(formData, "ai_advice_shown")),
    photos: files.photos,
    video: files.video,
  };
}

export async function createTicketFromForm(
  user: User,
  formData: FormData,
): Promise<TicketCreateResult> {
  const draft = parseTicketFormData(formData);
  const room = await repository.getRoom(draft.room_id);
  if (!room) {
    throw new ApiError(404, "ROOM_NOT_FOUND", "Аудитория не найдена.");
  }
  const allowed = new Set(room.workstations.map((station) => station.id));
  for (const workstationId of draft.workstation_ids) {
    if (!allowed.has(workstationId)) {
      throw new ApiError(
        400,
        "WORKSTATION_NOT_FOUND",
        `Компьютер #${workstationId} не относится к аудитории ${room.number}.`,
      );
    }
  }

  const photoUploads = await Promise.all(
    draft.photos.map((file) => validateUploadedFile(file, "image")),
  );
  const videoUploads = await Promise.all(
    draft.video.map((file) => validateUploadedFile(file, "video")),
  );
  const stored = await persistUploads([...photoUploads, ...videoUploads]);

  let ticket: Ticket;
  try {
    ticket = await repository.createTicket({
      author_id: user.id,
      room_id: draft.room_id,
      description: draft.description,
      workstation_ids: draft.workstation_ids,
      priority: draft.priority,
      ai_summary: draft.ai_summary,
      ai_advice_shown: draft.ai_advice_shown,
      attachments: stored.attachments satisfies NewAttachment[],
      now: new Date(),
    });
  } catch (error) {
    await stored.cleanup();
    throw error;
  }

  const updatedRoom = await repository.getRoom(draft.room_id);
  return {
    ticket,
    room_status_color: updatedRoom?.status_color ?? "green",
  };
}

export async function updateTicketStatus(
  ticketId: number,
  statusInput: unknown,
): Promise<TicketStatusUpdate> {
  if (statusInput !== "new" && statusInput !== "in_progress" && statusInput !== "resolved") {
    throw badRequest("status должен быть new, in_progress или resolved.");
  }
  const status: TicketStatus = statusInput;
  return repository.updateTicketStatus(ticketId, status);
}

export async function deleteTicket(ticketId: number): Promise<TicketDeleteResult> {
  const result = await repository.deleteTicket(ticketId);
  await removeUploadUrls(result.deleted_attachments);
  return result;
}

export function parseTicketId(raw: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new ApiError(404, "TICKET_NOT_FOUND", "Заявка не найдена.");
  }
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new ApiError(404, "TICKET_NOT_FOUND", "Заявка не найдена.");
  }
  return id;
}

export async function recordPreventedTicket(
  user: User,
  body: Record<string, unknown>,
): Promise<PreventedTicketRecord> {
  const roomId =
    typeof body.room_id === "string" ? Number(body.room_id) : body.room_id;
  if (typeof roomId !== "number" || !Number.isSafeInteger(roomId) || roomId <= 0) {
    throw badRequest("Укажите корректный room_id.");
  }
  const rawIds = body.workstation_ids;
  if (rawIds !== undefined && !Array.isArray(rawIds)) {
    throw badRequest("workstation_ids должен быть массивом чисел.");
  }
  const workstationIds: number[] = [];
  for (const item of rawIds ?? []) {
    if (typeof item !== "number" || !Number.isSafeInteger(item) || item <= 0) {
      throw badRequest("workstation_ids должен содержать положительные целые числа.");
    }
    workstationIds.push(item);
  }
  const aiSummary =
    typeof body.ai_summary === "string" && body.ai_summary.trim()
      ? body.ai_summary.trim().slice(0, 4000)
      : null;

  const room = await repository.getRoom(roomId);
  if (!room) throw new ApiError(404, "ROOM_NOT_FOUND", "Аудитория не найдена.");
  const allowed = new Set(room.workstations.map((station) => station.id));
  for (const id of workstationIds) {
    if (!allowed.has(id)) {
      throw new ApiError(
        400,
        "WORKSTATION_NOT_FOUND",
        `Компьютер #${id} не относится к выбранной аудитории.`,
      );
    }
  }
  return repository.recordPrevented({
    author_id: user.id,
    room_id: roomId,
    workstation_ids: [...new Set(workstationIds)],
    ai_summary: aiSummary,
    now: new Date(),
  });
}
