"use client";

import { Icon } from "@/components/ui/Icon";
import type { Workstation, WorkstationStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

interface RoomPlanProps {
  workstations: Workstation[];
  selectedIds: number[];
  disabled?: boolean;
  /** В Конференц-зале и Переговорной нет отдельного преподавательского ПК. */
  showTeacherDesk?: boolean;
  onToggle: (workstationId: number) => void;
}

const STATUS_LABEL: Record<WorkstationStatus, string> = {
  ok: "исправен",
  warning: "есть открытая заявка",
  broken: "требует внимания",
};

function PlanBlueprint({ showTeacherDesk }: { showTeacherDesk: boolean }) {
  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 500 400"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <pattern id="plan-dots" width="22" height="22" patternUnits="userSpaceOnUse">
          <circle cx="1.2" cy="1.2" r="1.1" fill="var(--plan-dot)" />
        </pattern>
      </defs>
      <rect width="500" height="400" fill="url(#plan-dots)" />

      {showTeacherDesk && (
        <g>
          <rect
            x="162"
            y="22"
            width="176"
            height="36"
            rx="14"
            fill="var(--plan-desk)"
            stroke="var(--plan-desk-edge)"
          />
          <rect
            x="225"
            y="8"
            width="50"
            height="22"
            rx="7"
            fill="var(--plan-monitor)"
            opacity="0.9"
          />
          <rect
            x="245"
            y="28"
            width="10"
            height="7"
            rx="2"
            fill="var(--plan-monitor-edge)"
          />
          <path
            d="M186 41h54M266 41h54"
            stroke="var(--plan-seat-line)"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <text
            x="250"
            y="66"
            textAnchor="middle"
            fill="var(--plan-hint)"
            fontSize="9"
            fontFamily="var(--font-sans)"
            fontWeight="700"
            letterSpacing="2"
          >
            ПРЕПОДАВАТЕЛЬ
          </text>
        </g>
      )}

      <g fill="var(--plan-window-bg)" stroke="var(--plan-window-line)">
        <rect x="3" y="116" width="9" height="82" rx="4" />
        <rect x="3" y="214" width="9" height="82" rx="4" />
        <rect x="488" y="116" width="9" height="82" rx="4" />
        <rect x="488" y="214" width="9" height="82" rx="4" />
      </g>

      <g>
        <rect
          x="438"
          y="368"
          width="46"
          height="8"
          rx="4"
          fill="var(--plan-door)"
        />
        <path
          d="M448 376a18 18 0 0 1 26 0"
          fill="none"
          stroke="var(--plan-seat-line)"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

export function RoomPlan({
  workstations,
  selectedIds,
  disabled = false,
  showTeacherDesk = true,
  onToggle,
}: RoomPlanProps) {
  const selected = new Set(selectedIds);

  return (
    <div className="plan-surface">
      <PlanBlueprint showTeacherDesk={showTeacherDesk} />
      <span className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-ink/[0.06] bg-surface/70 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.12em] text-muted backdrop-blur">
        <Icon name="monitor" size={11} />
        {workstations.length} ПК
      </span>
      {workstations.map((station) => {
        const isSelected = selected.has(station.id);
        return (
          <button
            key={station.id}
            type="button"
            className="ws-tile group"
            data-status={station.status}
            data-selected={isSelected}
            style={{ left: `${station.pos_x}%`, top: `${station.pos_y}%` }}
            onClick={() => onToggle(station.id)}
            disabled={disabled}
            aria-pressed={isSelected}
            aria-label={`${station.label}, ${STATUS_LABEL[station.status]}${isSelected ? ", выбран" : ""}`}
            title={`${station.label} · ${STATUS_LABEL[station.status]}`}
          >
            <span
              className={cn(
                "absolute left-1.5 top-1.5 size-1.5 rounded-full",
                station.status === "ok" && "bg-green",
                station.status === "warning" && "bg-amber",
                station.status === "broken" && "bg-red",
              )}
            />
            {isSelected && (
              <span className="absolute -right-1.5 -top-1.5 flex size-5 animate-pop items-center justify-center rounded-full bg-brand-solid text-white shadow-button">
                <Icon name="check" size={11} strokeWidth={2.8} />
              </span>
            )}
            <span className="relative flex items-center justify-center">
              <Icon
                name="monitor"
                strokeWidth={1.7}
                className={cn(
                  "ws-tile-icon transition-colors",
                  isSelected
                    ? "text-brand"
                    : station.status === "broken"
                      ? "text-red/80"
                      : station.status === "warning"
                        ? "text-amber/90"
                        : "text-ink-soft/70",
                )}
              />
            </span>
            <span
              className={cn(
                "ws-tile-label transition-colors",
                isSelected ? "text-brand" : "text-ink-soft/70",
              )}
            >
              {station.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
