"use client";

import type { CSSProperties } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { roomColorLabel } from "@/lib/domain/status";
import type { RoomSummary } from "@/lib/types";

const ROOM_ICONS: Record<string, IconName> = {
  code: "monitor",
  terminal: "grid",
  network: "wifi",
  cpu: "bolt",
};

interface FloorPlanProps {
  aspectRatio: string;
  rooms: RoomSummary[];
  onRoomClick: (roomId: number) => void;
}

function FloorBlueprint() {
  return (
    <svg
      className="floorplan-blueprint"
      viewBox="0 0 1000 720"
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
      <rect width="1000" height="720" fill="url(#floor-grid)" />
      <rect
        x="26"
        y="299"
        width="948"
        height="86"
        rx="28"
        fill="var(--blueprint-corridor)"
        stroke="var(--blueprint-line)"
      />
      <path
        d="M 70 342 H 930"
        fill="none"
        stroke="var(--blueprint-faint)"
        strokeWidth="2"
        strokeDasharray="10 12"
        strokeLinecap="round"
      />
      <text
        x="500"
        y="338"
        textAnchor="middle"
        fill="var(--blueprint-text)"
        fontSize="11"
        fontFamily="var(--font-sans)"
        fontWeight="700"
        letterSpacing="4"
      >
        КОРИДОР
      </text>

      <g fill="none" stroke="var(--blueprint-line-strong)" strokeWidth="2">
        <rect
          x="472"
          y="64"
          width="56"
          height="198"
          rx="12"
          fill="var(--blueprint-surface)"
        />
        {Array.from({ length: 8 }, (_, index) => (
          <path key={index} d={`M 480 ${86 + index * 21} H 520`} strokeLinecap="round" />
        ))}
        <path d="M 500 76 V 250" stroke="var(--blueprint-line)" />
      </g>

      <g>
        <rect
          x="472"
          y="426"
          width="56"
          height="214"
          rx="12"
          fill="var(--blueprint-surface)"
          stroke="var(--blueprint-line)"
        />
        <rect
          x="480"
          y="650"
          width="40"
          height="28"
          rx="8"
          fill="var(--blueprint-entry-bg)"
        />
        <path
          d="m495 669 5-7 5 7"
          fill="none"
          stroke="var(--blueprint-entry-line)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text
          x="500"
          y="704"
          textAnchor="middle"
          fill="var(--blueprint-text)"
          fontSize="10"
          fontFamily="var(--font-sans)"
          fontWeight="700"
          letterSpacing="2.5"
        >
          ВХОД
        </text>
      </g>

      <g fill="var(--blueprint-plant)">
        <circle cx="44" cy="682" r="7" />
        <circle cx="54" cy="674" r="5" />
        <circle cx="66" cy="683" r="6" />
      </g>
      <g fill="var(--blueprint-plant-soft)">
        <circle cx="946" cy="44" r="7" />
        <circle cx="936" cy="36" r="5" />
      </g>
    </svg>
  );
}

export function FloorPlan({ aspectRatio, rooms, onRoomClick }: FloorPlanProps) {
  return (
    <div
      className="floorplan-shell relative w-full overflow-hidden rounded-lg border border-line"
      style={{ aspectRatio }}
    >
      <FloorBlueprint />
      {rooms.map((room, index) => {
        const statusText = roomColorLabel(room.status_color);
        const aria = `Аудитория ${room.number}, ${room.title}. ${statusText}, ${room.total_workstations} ПК.`;
        const style = {
          left: `${room.svg_coords.x}%`,
          top: `${room.svg_coords.y}%`,
          width: `${room.svg_coords.w}%`,
          height: `${room.svg_coords.h}%`,
          animationDelay: `${index * 70}ms`,
        } satisfies CSSProperties;

        return (
          <button
            key={room.id}
            type="button"
            className="map-room group text-left"
            data-color={room.status_color}
            style={style}
            onClick={() => onRoomClick(room.id)}
            aria-label={aria}
          >
            <span className="flex w-full items-start justify-between gap-2">
              <span
                className="flex size-6 items-center justify-center rounded-[10px] sm:size-8 sm:rounded-xl"
                style={{ background: "var(--room-soft)", color: "var(--room)" }}
              >
                <Icon
                  name={ROOM_ICONS[room.icon] ?? "monitor"}
                  size={15}
                  className="sm:hidden"
                />
                <Icon
                  name={ROOM_ICONS[room.icon] ?? "monitor"}
                  size={18}
                  className="hidden sm:block"
                />
              </span>
              <span className="flex items-center gap-2">
                {room.affected_workstations_count > 0 && (
                  <span
                    className="hidden items-center gap-1 rounded-full px-2 py-1 font-mono text-[9px] font-semibold sm:inline-flex"
                    style={{ background: "var(--room-soft)", color: "var(--room)" }}
                  >
                  {room.affected_workstations_count} ПК
                  </span>
                )}
                <span
                  className="mt-1 size-2.5 shrink-0 rounded-full ring-2 ring-surface"
                  style={{ background: "var(--room)" }}
                />
              </span>
            </span>

            <span className="min-w-0">
              <span className="block font-mono text-[19px] font-bold leading-none tracking-[-0.04em] text-ink sm:text-[28px] xl:text-[32px]">
                {room.number}
              </span>
              <span className="mt-1 hidden truncate text-[11px] font-semibold text-ink/55 sm:block">
                {room.title}
              </span>
            </span>

            <span className="flex w-full items-center justify-between gap-2">
              <span
                className="truncate text-[9px] font-bold uppercase tracking-[0.10em] sm:text-[10px]"
                style={{ color: "var(--room)" }}
              >
                {statusText}
              </span>
              <span className="hidden items-center gap-1 font-mono text-[9px] text-ink/35 lg:flex">
                {room.total_workstations} ПК
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
