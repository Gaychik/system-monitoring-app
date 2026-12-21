"use client";

import type { CSSProperties } from "react";
import type { FloorZone } from "@/config/floorplan";
import { Icon } from "@/components/ui/Icon";
import { roomColorLabel } from "@/lib/domain/status";
import type { RoomColor, RoomSummary } from "@/lib/types";

interface FloorPlanProps {
  aspectRatio: string;
  rooms: RoomSummary[];
  zones: FloorZone[];
  onRoomClick: (roomId: number) => void;
}

const SHORT_STATUS: Record<RoomColor, string> = {
  green: "Норма",
  yellow: "Заявки",
  red: "Критично",
};

function hexLuminance(hex: string): number {
  const normalized = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) return 0.5;
  const channels = [0, 2, 4].map((offset) => {
    const value = parseInt(normalized.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return (
    0.2126 * (channels[0] ?? 0) +
    0.7152 * (channels[1] ?? 0) +
    0.0722 * (channels[2] ?? 0)
  );
}

/**
 * Фон плашки градиентный; название стоит в верхнем левом углу, где начинается
 * brand_color_1. Поэтому контраст текста считаем по первому цвету, а не по
 * среднему: белый+красный и серый+красный получают тёмный текст на светлой
 * части, а чёрный/синий/кофейный — светлый.
 */
function plaqueInk(room: RoomSummary): "dark" | "light" {
  return hexLuminance(room.brand_color_1) > 0.2 ? "dark" : "light";
}

/** Цвет текста для нижних бейджей — по второму цвету градиента (там, где они стоят). */
function plaqueMetaInk(room: RoomSummary): "dark" | "light" {
  return hexLuminance(room.brand_color_2 ?? room.brand_color_1) > 0.2
    ? "dark"
    : "light";
}

/** Мягкий перенос в camelCase-названиях (WhisperArts → Whisper|Arts), чтобы не рвать слово случайно. */
function titleWithSoftBreaks(title: string): string {
  return title.replace(/([a-zа-яё])([A-ZА-ЯЁ])/g, "$1\u200b$2");
}

function FloorBlueprint() {
  return (
    <svg
      className="floorplan-blueprint"
      viewBox="0 0 1000 420"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <pattern id="floor-grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path
            d="M 40 0 L 0 0 0 40"
            fill="none"
            stroke="var(--blueprint-grid)"
            strokeWidth="1"
          />
        </pattern>
      </defs>
      <rect width="1000" height="420" fill="url(#floor-grid)" />
      {/* Внешний контур здания 3-го этажа. */}
      <rect
        x="20"
        y="14"
        width="960"
        height="340"
        rx="16"
        fill="var(--blueprint-surface)"
        stroke="var(--blueprint-line-strong)"
        strokeWidth="3"
      />
    </svg>
  );
}

function FloorZoneLayer({ zones }: { zones: FloorZone[] }) {
  return (
    <>
      {zones.map((zone) => {
        const style = {
          left: `${zone.svg_coords.x}%`,
          top: `${zone.svg_coords.y}%`,
          width: `${zone.svg_coords.w}%`,
          height: `${zone.svg_coords.h}%`,
        } satisfies CSSProperties;
        return (
          <div
            key={zone.id}
            className="floor-zone"
            data-kind={zone.kind}
            style={style}
            aria-hidden="true"
          >
            {zone.kind === "entrance" ? (
              <span className="floor-zone-entrance" title={zone.label}>
                <Icon name="arrowRight" size={12} aria-hidden="true" />
                <span>Вход</span>
                <span>Выход</span>
              </span>
            ) : (
              <span className="floor-zone-label">{zone.label}</span>
            )}
          </div>
        );
      })}
    </>
  );
}

export function FloorPlan({ aspectRatio, rooms, zones, onRoomClick }: FloorPlanProps) {
  return (
    <div className="-mx-0.5 overflow-x-auto pb-1 sm:mx-0">
      <div
        className="floorplan-shell relative w-full min-w-[680px] overflow-hidden rounded-lg border border-line sm:min-w-0"
        style={{ aspectRatio }}
      >
        <FloorBlueprint />
        <FloorZoneLayer zones={zones} />
        {rooms.map((room, index) => {
        const statusText = roomColorLabel(room.status_color);
        const aria = `Аудитория ${room.title}. ${statusText}, ${room.total_workstations} ПК.`;
        const style = {
          left: `${room.svg_coords.x}%`,
          top: `${room.svg_coords.y}%`,
          width: `${room.svg_coords.w}%`,
          height: `${room.svg_coords.h}%`,
          animationDelay: `${index * 45}ms`,
          "--brand-1": room.brand_color_1,
          "--brand-2": room.brand_color_2 ?? room.brand_color_1,
        } as CSSProperties;

        return (
          <button
            key={room.id}
            type="button"
            className="map-room group"
            data-color={room.status_color}
            data-plaque-ink={plaqueInk(room)}
            data-plaque-meta-ink={plaqueMetaInk(room)}
            data-narrow={room.svg_coords.w < 10 ? "true" : undefined}
            data-compact={room.svg_coords.h < 15 ? "true" : undefined}
            style={style}
            onClick={() => onRoomClick(room.id)}
            aria-label={aria}
            title={`${room.title} · ${statusText} · ${room.total_workstations} ПК`}
          >
            <span className="map-room-title">{titleWithSoftBreaks(room.title)}</span>
            <span className="map-room-meta">
              <span className="map-room-meta-left">
                <span className="map-room-status" title={statusText}>
                  <span className="map-room-status-dot" />
                  <span className="map-room-status-text">{SHORT_STATUS[room.status_color]}</span>
                </span>
                {room.total_workstations === 0 && (
                  <span className="map-room-empty">пусто</span>
                )}
              </span>
              <span className="map-room-count">
                {room.total_workstations} ПК
              </span>
            </span>
          </button>
        );
        })}
      </div>
    </div>
  );
}
