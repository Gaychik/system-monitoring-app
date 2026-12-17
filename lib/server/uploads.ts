import { randomUUID } from "node:crypto";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  MAX_PHOTO_BYTES,
  MAX_VIDEO_BYTES,
  resolveFileType,
  type ResolvedFileType,
} from "@/lib/files/validation";
import type { NewAttachment } from "@/lib/server/db/types";
import { ApiError } from "@/lib/server/errors";
import { resolveUploadsDir } from "@/lib/server/paths";
import type { AttachmentType } from "@/lib/types";

export interface ValidatedUpload {
  file: File;
  kind: AttachmentType;
  mime: string;
  extension: string;
  file_name: string;
  size_bytes: number;
}

export interface StoredUploads {
  attachments: NewAttachment[];
  cleanup: () => Promise<void>;
}

const noop = async () => undefined;

function sanitizeOriginalName(name: string): string {
  const base = path.basename(name).replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (base || "file").slice(0, 160);
}

function magicMatches(mime: string, bytes: Uint8Array): boolean {
  const starts = (...values: number[]) => values.every((value, index) => bytes[index] === value);
  switch (mime) {
    case "image/jpeg":
      return starts(0xff, 0xd8, 0xff);
    case "image/png":
      return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "image/webp": {
      const ascii = Buffer.from(bytes).toString("ascii");
      return ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP";
    }
    case "video/mp4":
    case "video/quicktime":
      return Buffer.from(bytes.slice(4, 8)).toString("ascii") === "ftyp";
    default:
      return false;
  }
}

export async function validateUploadedFile(
  file: File,
  expectedKind: AttachmentType,
): Promise<ValidatedUpload> {
  const resolved = resolveFileType({ name: file.name, type: file.type });
  if (!resolved || resolved.kind !== expectedKind) {
    throw new ApiError(
      415,
      "FILE_TYPE_NOT_ALLOWED",
      expectedKind === "image"
        ? "Можно прикрепить только JPG, PNG или WebP."
        : "Видео должно быть в формате MP4 или MOV.",
    );
  }
  const limit = expectedKind === "image" ? MAX_PHOTO_BYTES : MAX_VIDEO_BYTES;
  if (file.size > limit) {
    throw new ApiError(
      413,
      "FILE_TOO_LARGE",
      expectedKind === "image"
        ? "Фото больше допустимого размера (10 МБ)."
        : "Видео больше допустимого размера (50 МБ).",
    );
  }
  if (file.size === 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Файл пустой — выберите другой.");
  }

  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!magicMatches(resolved.mime, head)) {
    throw new ApiError(
      415,
      "FILE_TYPE_NOT_ALLOWED",
      "Содержимое файла не похоже на заявленный формат.",
    );
  }

  return {
    file,
    kind: expectedKind,
    mime: resolved.mime,
    extension: resolved.extension,
    file_name: sanitizeOriginalName(file.name),
    size_bytes: file.size,
  };
}

export async function persistUploads(files: ValidatedUpload[]): Promise<StoredUploads> {
  if (files.length === 0) {
    return { attachments: [], cleanup: noop };
  }
  const root = resolveUploadsDir();
  const folder = randomUUID();
  const ticketFolder = path.join(root, "tickets", folder);
  await mkdir(ticketFolder, { recursive: true });

  try {
    const attachments: NewAttachment[] = [];
    for (const upload of files) {
      const generatedName = `${randomUUID()}.${upload.extension}`;
      const absolutePath = path.join(ticketFolder, generatedName);
      const bytes = Buffer.from(await upload.file.arrayBuffer());
      await writeFile(absolutePath, bytes, { flag: "wx" });
      attachments.push({
        file_url: `/uploads/tickets/${folder}/${generatedName}`,
        file_type: upload.kind,
        file_name: upload.file_name,
        mime_type: upload.mime,
        size_bytes: upload.size_bytes,
      });
    }
    return {
      attachments,
      cleanup: async () => {
        await rm(ticketFolder, { recursive: true, force: true });
      },
    };
  } catch (error) {
    await rm(ticketFolder, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

export function resolvePublicUploadPath(segments: string[]): string | null {
  const root = resolveUploadsDir();
  if (segments.length === 0) return null;
  for (const segment of segments) {
    if (!segment || segment === "." || segment === ".." || /[\\/\0]/.test(segment)) {
      return null;
    }
  }
  const candidate = path.resolve(root, ...segments);
  const rootWithSeparator = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (!candidate.startsWith(rootWithSeparator)) return null;
  return candidate;
}

/** Удаляет локальные файлы по URL вида /uploads/tickets/... (после удаления заявки). */
export async function removeUploadUrls(urls: string[]): Promise<void> {
  await Promise.all(
    urls.map(async (url) => {
      if (!url.startsWith("/uploads/")) return;
      let segments: string[];
      try {
        segments = url
          .slice("/uploads/".length)
          .split("/")
          .map((segment) => decodeURIComponent(segment));
      } catch {
        return;
      }
      const filePath = resolvePublicUploadPath(segments);
      if (!filePath) return;
      await rm(filePath, { force: true }).catch(() => undefined);
      const parent = path.dirname(filePath);
      await rm(parent, { force: true }).catch(() => undefined);
    }),
  );
}

const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
  mov: "video/quicktime",
};

export function contentTypeForUpload(fileName: string): string {
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  return CONTENT_TYPES[extension] ?? "application/octet-stream";
}

/** Полная очистка локальных загрузок (используется только в служебных скриптах). */
export async function clearUploads(): Promise<void> {
  const root = resolveUploadsDir();
  try {
    const entries = await readdir(root);
    await Promise.all(
      entries.map((entry) => rm(path.join(root, entry), { recursive: true, force: true })),
    );
  } catch {
    // Каталога ещё нет — очищать нечего.
  }
}
