"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/Icon";
import type { Attachment } from "@/lib/types";
import { cn } from "@/lib/utils";

interface LightboxProps {
  photos: Attachment[];
  index: number;
  onClose: () => void;
  onNavigate: (delta: number) => void;
}

const LIGHTBOX_FOCUSABLE =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

function Lightbox({ photos, index, onClose, onNavigate }: LightboxProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const onNavigateRef = useRef(onNavigate);
  onCloseRef.current = onClose;
  onNavigateRef.current = onNavigate;
  const photo = photos[index];

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => closeRef.current?.focus(), 30);

    const handleKeyDown = (event: KeyboardEvent) => {
      // Гасим событие на фазе capture, чтобы внешнее окно деталей не
      // перехватило Escape/Tab, пока открыт полноэкранный просмотр.
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        onNavigateRef.current(1);
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        onNavigateRef.current(-1);
        return;
      }
      if (event.key === "Tab" && overlayRef.current) {
        const focusables = Array.from(
          overlayRef.current.querySelectorAll<HTMLElement>(LIGHTBOX_FOCUSABLE),
        ).filter((element) => element.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", handleKeyDown, true);
      previousFocus?.focus?.({ preventScroll: true });
    };
  }, []);

  if (!photo) return null;
  return createPortal(
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Фото ${index + 1} из ${photos.length}`}
      className="fixed inset-0 z-[200] flex animate-fade-in flex-col bg-black/95 text-white backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCloseRef.current();
      }}
    >
      <div className="relative z-10 flex items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/40">
            Фото {index + 1} из {photos.length}
          </p>
          <p className="mt-1 truncate text-[12px] font-semibold text-white/75">
            {photo.file_name}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <a
            href={photo.file_url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex size-10 items-center justify-center rounded-xl text-white/60 transition hover:bg-white/10 hover:text-white"
            aria-label="Открыть оригинал в новой вкладке"
          >
            <Icon name="externalLink" size={18} />
          </a>
          <button
            ref={closeRef}
            type="button"
            onClick={() => onCloseRef.current()}
            className="flex size-10 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20"
            aria-label="Закрыть просмотр"
          >
            <Icon name="x" size={20} />
          </button>
        </div>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-4 sm:px-16 sm:pb-7"
        onClick={(event) => {
          if (event.target === event.currentTarget) onCloseRef.current();
        }}
      >
        {photos.length > 1 && (
          <button
            type="button"
            onClick={() => onNavigateRef.current(-1)}
            className="absolute left-2 z-10 flex size-11 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20 sm:left-5"
            aria-label="Предыдущее фото"
          >
            <Icon name="chevronLeft" size={22} />
          </button>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photo.file_url}
          alt={photo.file_name}
          className="max-h-full max-w-full rounded-2xl object-contain shadow-[0_30px_80px_-30px_rgba(0,0,0,0.8)]"
          onClick={(event) => event.stopPropagation()}
        />
        {photos.length > 1 && (
          <button
            type="button"
            onClick={() => onNavigateRef.current(1)}
            className="absolute right-2 z-10 flex size-11 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20 sm:right-5"
            aria-label="Следующее фото"
          >
            <Icon name="chevronRight" size={22} />
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function MediaGallery({ attachments }: { attachments: Attachment[] }) {
  const photos = attachments.filter((attachment) => attachment.file_type === "image");
  const videos = attachments.filter((attachment) => attachment.file_type === "video");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  if (attachments.length === 0) return null;

  return (
    <section aria-label="Вложения">
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-[13px] font-bold text-ink">
          <Icon name="image" size={16} className="text-muted" />
          Вложения
        </h3>
        <span className="font-mono text-[10px] text-muted">{attachments.length}</span>
      </div>
      <div className="space-y-3">
        {photos.length > 0 && (
          <div
            className={cn(
              "grid gap-2.5",
              photos.length === 1
                ? "grid-cols-1"
                : "grid-cols-2 sm:grid-cols-3",
            )}
          >
            {photos.map((photo, index) => (
              <button
                key={photo.id}
                type="button"
                onClick={() => setLightboxIndex(index)}
                className={cn(
                  "group relative overflow-hidden rounded-lg border border-line bg-paper text-left focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/20",
                  photos.length === 1 ? "aspect-[16/10]" : "aspect-[4/3]",
                )}
                aria-label={`Открыть фото ${index + 1} на весь экран`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.file_url}
                  alt={photo.file_name}
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
                />
                <span className="absolute inset-0 flex items-end justify-end bg-gradient-to-t from-ink/35 via-transparent to-transparent p-2.5 opacity-0 transition group-hover:opacity-100">
                  <span className="flex size-8 items-center justify-center rounded-full bg-surface/95 text-ink shadow">
                    <Icon name="search" size={15} />
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
        {videos.map((video) => (
          <video
            key={video.id}
            src={video.file_url}
            controls
            playsInline
            preload="metadata"
            className="aspect-video w-full rounded-lg border border-line bg-black object-contain"
          >
            Ваш браузер не поддерживает воспроизведение видео.
          </video>
        ))}
      </div>
      {lightboxIndex !== null && (
        <Lightbox
          photos={photos}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onNavigate={(delta) =>
            setLightboxIndex((current) => {
              if (current === null) return null;
              return (current + delta + photos.length) % photos.length;
            })
          }
        />
      )}
    </section>
  );
}
