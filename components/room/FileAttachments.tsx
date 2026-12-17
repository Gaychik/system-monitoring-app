"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Icon } from "@/components/ui/Icon";
import {
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  MAX_VIDEO_BYTES,
  PHOTO_ACCEPT,
  VIDEO_ACCEPT,
} from "@/lib/files/validation";
import type { DraftFile } from "@/lib/client/useTicketFiles";
import { cn, formatBytes } from "@/lib/utils";

interface FileAttachmentsProps {
  photos: DraftFile[];
  video: DraftFile | null;
  error: string | null;
  disabled?: boolean;
  onAddPhotos: (files: File[]) => void;
  onAddVideo: (files: File[]) => void;
  onRemovePhoto: (id: string) => void;
  onRemoveVideo: () => void;
  onClearError: () => void;
}

export function FileAttachments({
  photos,
  video,
  error,
  disabled = false,
  onAddPhotos,
  onAddVideo,
  onRemovePhoto,
  onRemoveVideo,
  onClearError,
}: FileAttachmentsProps) {
  const photoLibraryRef = useRef<HTMLInputElement>(null);
  const photoCameraRef = useRef<HTMLInputElement>(null);
  const videoFileRef = useRef<HTMLInputElement>(null);
  const videoCameraRef = useRef<HTMLInputElement>(null);
  const [photoDrag, setPhotoDrag] = useState(false);
  const [videoDrag, setVideoDrag] = useState(false);

  const handleInput = (
    event: ChangeEvent<HTMLInputElement>,
    target: "photo" | "video",
  ) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    if (target === "photo") onAddPhotos(files);
    else onAddVideo(files);
  };

  const handlePhotoDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setPhotoDrag(false);
    if (disabled) return;
    const files = Array.from(event.dataTransfer.files);
    if (files.length > 0) onAddPhotos(files);
  };

  const handleVideoDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setVideoDrag(false);
    if (disabled) return;
    const files = Array.from(event.dataTransfer.files);
    if (files.length > 0) onAddVideo(files);
  };

  const photoLimitReached = photos.length >= MAX_PHOTOS;

  return (
    <div>
      <div className="mb-2 flex items-end justify-between gap-3">
        <span className="text-[13px] font-semibold text-ink-soft">Фото и видео</span>
        <span className="text-[11px] text-muted">необязательно, но очень помогает</span>
      </div>

      <div className="space-y-3">
        <div>
          <div
            onDragOver={(event) => {
              event.preventDefault();
              if (!disabled) setPhotoDrag(true);
            }}
            onDragLeave={(event) => {
              const related = event.relatedTarget;
              if (related instanceof Node && event.currentTarget.contains(related)) return;
              setPhotoDrag(false);
            }}
            onDrop={handlePhotoDrop}
            className={cn(
              "rounded-lg border border-dashed p-3.5 transition-all duration-200 sm:p-4",
              photoDrag
                ? "border-brand bg-brand-soft/70"
                : "border-ink/[0.12] bg-cream/60",
              disabled && "opacity-60",
            )}
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface text-ink-soft shadow-sm">
                <Icon name="image" size={19} />
              </span>
              <div className="min-w-[140px] flex-1">
                <p className="text-[13px] font-bold text-ink">
                  Фото {photos.length > 0 && <span className="font-mono text-[11px] font-semibold text-muted">{photos.length}/{MAX_PHOTOS}</span>}
                </p>
                <p className="mt-0.5 text-[11px] leading-4 text-muted">
                  JPG, PNG или WebP · до {formatBytes(MAX_PHOTO_BYTES)} каждое
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => photoCameraRef.current?.click()}
                  disabled={disabled || photoLimitReached}
                  className="btn-outline h-9 min-h-0 px-3 py-1.5 text-[11px]"
                >
                  <Icon name="camera" size={14} />
                  Снять
                </button>
                <button
                  type="button"
                  onClick={() => photoLibraryRef.current?.click()}
                  disabled={disabled || photoLimitReached}
                  className="btn-outline h-9 min-h-0 px-3 py-1.5 text-[11px]"
                >
                  <Icon name="plus" size={14} />
                  Выбрать
                </button>
              </div>
            </div>
            {photoLimitReached && (
              <p className="mt-2 text-[11px] text-muted">
                Достигнут лимит: {MAX_PHOTOS} фото. Можно удалить лишнее и добавить другое.
              </p>
            )}
          </div>

          <input
            ref={photoLibraryRef}
            type="file"
            accept={PHOTO_ACCEPT}
            multiple
            className="sr-only"
            onChange={(event) => handleInput(event, "photo")}
            tabIndex={-1}
          />
          <input
            ref={photoCameraRef}
            type="file"
            accept={PHOTO_ACCEPT}
            capture="environment"
            className="sr-only"
            onChange={(event) => handleInput(event, "photo")}
            tabIndex={-1}
          />

          {photos.length > 0 && (
            <div className="mt-3 grid animate-fade-up grid-cols-3 gap-2.5 sm:grid-cols-4">
              {photos.map((photo, index) => (
                <div
                  key={photo.id}
                  className="group relative aspect-square overflow-hidden rounded-lg border border-line bg-paper"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.url}
                    alt={`Фото ${index + 1}: ${photo.file.name}`}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]"
                  />
                  <button
                    type="button"
                    onClick={() => onRemovePhoto(photo.id)}
                    disabled={disabled}
                    aria-label={`Удалить фото ${photo.file.name}`}
                    className="absolute right-1.5 top-1.5 flex size-7 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur transition hover:bg-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
                  >
                    <Icon name="x" size={14} />
                  </button>
                  <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-ink/75 to-transparent px-2 pb-1.5 pt-5 text-[9px] font-medium text-white/85">
                    {photo.file.name}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          {video ? (
            <div className="relative overflow-hidden rounded-lg border border-line bg-night">
              <video
                src={video.url}
                controls
                playsInline
                preload="metadata"
                className="aspect-video w-full bg-black object-contain"
              />
              <button
                type="button"
                onClick={onRemoveVideo}
                disabled={disabled}
                aria-label="Удалить видео"
                className="absolute right-2.5 top-2.5 flex size-8 items-center justify-center rounded-full bg-black/75 text-white backdrop-blur transition hover:bg-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
              >
                <Icon name="trash" size={15} />
              </button>
              <div className="flex items-center gap-2.5 px-3.5 py-3 text-white">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/10">
                  <Icon name="video" size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold">{video.file.name}</p>
                  <p className="mt-0.5 text-[10px] text-white/45">
                    {formatBytes(video.file.size)} · MP4/MOV
                  </p>
                </div>
                <span className="rounded-full bg-white/10 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.1em] text-white/55">
                  видео
                </span>
              </div>
            </div>
          ) : (
            <div
              onDragOver={(event) => {
                event.preventDefault();
                if (!disabled) setVideoDrag(true);
              }}
              onDragLeave={(event) => {
                const related = event.relatedTarget;
                if (related instanceof Node && event.currentTarget.contains(related)) return;
                setVideoDrag(false);
              }}
              onDrop={handleVideoDrop}
              className={cn(
                "rounded-lg border border-dashed p-3.5 transition-all duration-200 sm:p-4",
                videoDrag
                  ? "border-brand bg-brand-soft/70"
                  : "border-ink/[0.12] bg-cream/60",
                disabled && "opacity-60",
              )}
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface text-ink-soft shadow-sm">
                  <Icon name="video" size={19} />
                </span>
                <div className="min-w-[140px] flex-1">
                  <p className="text-[13px] font-bold text-ink">Видео</p>
                  <p className="mt-0.5 text-[11px] leading-4 text-muted">
                    MP4 или MOV · до {formatBytes(MAX_VIDEO_BYTES)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => videoCameraRef.current?.click()}
                    disabled={disabled}
                    className="btn-outline h-9 min-h-0 rounded-xl px-3 py-1.5 text-[11px]"
                  >
                    <Icon name="camera" size={14} />
                    Снять
                  </button>
                  <button
                    type="button"
                    onClick={() => videoFileRef.current?.click()}
                    disabled={disabled}
                    className="btn-outline h-9 min-h-0 rounded-xl px-3 py-1.5 text-[11px]"
                  >
                    <Icon name="plus" size={14} />
                    Выбрать
                  </button>
                </div>
              </div>
            </div>
          )}
          <input
            ref={videoFileRef}
            type="file"
            accept={VIDEO_ACCEPT}
            className="sr-only"
            onChange={(event) => handleInput(event, "video")}
            tabIndex={-1}
          />
          <input
            ref={videoCameraRef}
            type="file"
            accept={VIDEO_ACCEPT}
            capture="environment"
            className="sr-only"
            onChange={(event) => handleInput(event, "video")}
            tabIndex={-1}
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2.5 rounded-2xl border border-red/20 bg-red-soft px-3.5 py-3 text-[12px] leading-5 text-red"
        >
          <Icon name="alertCircle" size={16} className="mt-0.5 shrink-0" />
          <p className="min-w-0 flex-1">{error}</p>
          <button
            type="button"
            onClick={onClearError}
            className="icon-button size-6 shrink-0 rounded-md"
            aria-label="Скрыть сообщение"
          >
            <Icon name="x" size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
