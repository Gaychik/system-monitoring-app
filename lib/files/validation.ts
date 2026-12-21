import type { AttachmentType } from "@/lib/types";
import { formatBytes } from "@/lib/utils";

export const MAX_PHOTOS = 5;
export const MAX_VIDEOS = 1;
/** Лимит на одно фото (в ТЗ задан только общий лимит видео). */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";
export const VIDEO_ACCEPT = "video/mp4,video/quicktime";

export const PHOTO_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const VIDEO_MIME_TYPES = ["video/mp4", "video/quicktime"] as const;

export interface FileLike {
  name: string;
  type: string;
  size: number;
}

export interface ResolvedFileType {
  kind: AttachmentType;
  mime: string;
  extension: string;
}

const TYPES_BY_EXTENSION: Record<string, ResolvedFileType> = {
  jpg: { kind: "image", mime: "image/jpeg", extension: "jpg" },
  jpeg: { kind: "image", mime: "image/jpeg", extension: "jpeg" },
  png: { kind: "image", mime: "image/png", extension: "png" },
  webp: { kind: "image", mime: "image/webp", extension: "webp" },
  mp4: { kind: "video", mime: "video/mp4", extension: "mp4" },
  mov: { kind: "video", mime: "video/quicktime", extension: "mov" },
};

const TYPES_BY_MIME: Record<string, ResolvedFileType> = {
  "image/jpeg": { kind: "image", mime: "image/jpeg", extension: "jpg" },
  "image/jpg": { kind: "image", mime: "image/jpeg", extension: "jpg" },
  "image/pjpeg": { kind: "image", mime: "image/jpeg", extension: "jpg" },
  "image/png": { kind: "image", mime: "image/png", extension: "png" },
  "image/webp": { kind: "image", mime: "image/webp", extension: "webp" },
  "video/mp4": { kind: "video", mime: "video/mp4", extension: "mp4" },
  "video/quicktime": { kind: "video", mime: "video/quicktime", extension: "mov" },
};

export function fileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  if (dot === -1) return "";
  return fileName.slice(dot + 1).toLowerCase();
}

export function normalizeMime(mime: string): string {
  const value = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!value || value === "application/octet-stream") return "";
  return value;
}

/**
 * Сопоставляет расширение и MIME-тип. Если оба указаны и противоречат друг другу,
 * файл отклоняется. Это защищает от подмены расширения.
 */
export function resolveFileType(file: Pick<FileLike, "name" | "type">): ResolvedFileType | null {
  const extension = fileExtension(file.name);
  const byExtension = TYPES_BY_EXTENSION[extension];
  const mime = normalizeMime(file.type);
  const byMime = mime ? TYPES_BY_MIME[mime] : undefined;

  if (byExtension && mime && !byMime) return null;
  if (byExtension && mime && byMime && byMime.kind !== byExtension.kind) return null;
  if (byExtension) return byExtension;
  if (byMime) return byMime;
  return null;
}

export function validateForKind(file: FileLike, kind: AttachmentType): string | null {
  const resolved = resolveFileType(file);
  if (!resolved || resolved.kind !== kind) {
    return kind === "image"
      ? "Можно прикрепить только JPG, PNG или WebP."
      : "Видео должно быть в формате MP4 или MOV.";
  }
  const limit = kind === "image" ? MAX_PHOTO_BYTES : MAX_VIDEO_BYTES;
  if (file.size > limit) {
    return kind === "image"
      ? `Фото больше ${formatBytes(limit)}. Уменьшите размер файла.`
      : `Видео больше ${formatBytes(limit)}. Загрузите файл меньшего размера.`;
  }
  if (file.size === 0) return "Файл пустой — выберите другой.";
  return null;
}

export function countLabel(kind: AttachmentType): string {
  return kind === "image" ? "фото" : "видео";
}
