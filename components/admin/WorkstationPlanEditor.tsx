"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Icon } from "@/components/ui/Icon";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { apiRequest } from "@/lib/client/api";
import type {
  RoomDetail,
  Workstation,
  WorkstationLayoutUpdate,
  WorkstationStatus,
} from "@/lib/types";
import { cn } from "@/lib/utils";

interface DraftStation {
  id: number;
  label: string;
  pos_x: number;
  pos_y: number;
  status: WorkstationStatus;
}

interface BaselineStation {
  label: string;
  pos_x: number;
  pos_y: number;
}

interface WorkstationPlanEditorProps {
  room: RoomDetail;
  onSaved?: () => void | Promise<void>;
}

const STATUS_DOT: Record<WorkstationStatus, string> = {
  ok: "bg-green",
  warning: "bg-amber",
  broken: "bg-red",
};

function toDraft(stations: Workstation[]): DraftStation[] {
  return stations.map((station) => ({
    id: station.id,
    label: station.label,
    pos_x: station.pos_x,
    pos_y: station.pos_y,
    status: station.status,
  }));
}

function toBaseline(stations: Workstation[]): Record<number, BaselineStation> {
  return Object.fromEntries(
    stations.map((station) => [
      station.id,
      {
        label: station.label,
        pos_x: station.pos_x,
        pos_y: station.pos_y,
      },
    ]),
  );
}

function clampPercent(value: number, min = 8, max = 92): number {
  return Math.min(max, Math.max(min, Math.round(value * 10) / 10));
}

interface DragState {
  id: number;
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
}

/**
 * Режим редактирования расстановки ПК для админа:
 * карточки перетаскиваются мышью/пальцем по большому полю аудитории,
 * подписи меняются в списке справа. Сохранение — одним batch-запросом
 * PATCH /api/admin/workstations/positions.
 */
export function WorkstationPlanEditor({ room, onSaved }: WorkstationPlanEditorProps) {
  const { toast } = useToast();
  const [stations, setStations] = useState<DraftStation[]>(() =>
    toDraft(room.workstations),
  );
  const [baseline, setBaseline] = useState<Record<number, BaselineStation>>(() =>
    toBaseline(room.workstations),
  );
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const planRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    setStations(toDraft(room.workstations));
    setBaseline(toBaseline(room.workstations));
    setDirty(false);
    setSelectedId(null);
    setError(null);
    // Редактируемая комнатная схема пересоздаётся только при смене комнаты
    // (родитель также меняет key при добавлении/удалении ПК).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id]);

  const changes = useMemo<WorkstationLayoutUpdate[]>(() => {
    return stations
      .filter((station) => {
        const original = baseline[station.id];
        return (
          !original ||
          original.label !== station.label ||
          original.pos_x !== station.pos_x ||
          original.pos_y !== station.pos_y
        );
      })
      .map((station) => ({
        id: station.id,
        label: station.label,
        pos_x: station.pos_x,
        pos_y: station.pos_y,
      }));
  }, [baseline, stations]);

  const updatePosition = useCallback((id: number, x: number, y: number) => {
    setStations((current) =>
      current.map((station) =>
        station.id === id ? { ...station, pos_x: x, pos_y: y } : station,
      ),
    );
    setDirty(true);
  }, []);

  const startDrag = (
    event: ReactPointerEvent<HTMLButtonElement>,
    station: DraftStation,
  ) => {
    if (saving) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    setSelectedId(station.id);
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      id: station.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: station.pos_x,
      originY: station.pos_y,
    };
    setDraggingId(station.id);
  };

  const moveDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (
      Math.abs(event.clientX - drag.startX) + Math.abs(event.clientY - drag.startY) <
      3
    ) {
      return;
    }
    const rect = planRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const dx = ((event.clientX - drag.startX) / rect.width) * 100;
    const dy = ((event.clientY - drag.startY) / rect.height) * 100;
    updatePosition(
      drag.id,
      clampPercent(drag.originX + dx),
      clampPercent(drag.originY + dy),
    );
  };

  const endDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Захват указателя мог быть уже потерян.
    }
    dragRef.current = null;
    setDraggingId(null);
  };

  const updateLabel = (id: number, label: string) => {
    setStations((current) =>
      current.map((station) => (station.id === id ? { ...station, label } : station)),
    );
    setDirty(true);
  };

  const reset = () => {
    setStations((current) =>
      current.map((station) => {
        const original = baseline[station.id];
        return original ? { ...station, ...original } : station;
      }),
    );
    setDirty(false);
    setError(null);
  };

  const save = async () => {
    if (saving || changes.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const data = await apiRequest<{ workstations: Workstation[] }>(
        "/api/admin/workstations/positions",
        {
          method: "PATCH",
          body: JSON.stringify({ updates: changes }),
        },
      );
      const saved = new Map(data.workstations.map((station) => [station.id, station]));
      setStations((current) =>
        current.map((station) => {
          const next = saved.get(station.id);
          return next
            ? {
                ...station,
                label: next.label,
                pos_x: next.pos_x,
                pos_y: next.pos_y,
              }
            : station;
        }),
      );
      setBaseline((current) => {
        const next = { ...current };
        for (const station of data.workstations) {
          next[station.id] = {
            label: station.label,
            pos_x: station.pos_x,
            pos_y: station.pos_y,
          };
        }
        return next;
      });
      setDirty(false);
      toast({ title: "Расстановка ПК сохранена", tone: "success" });
      await onSaved?.();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Не удалось сохранить расстановку ПК.",
      );
    } finally {
      setSaving(false);
    }
  };

  const selected = stations.find((station) => station.id === selectedId) ?? null;
  const patternId = `editor-plan-dots-${room.id}`;

  return (
    <section
      className="panel mt-5 overflow-hidden"
      aria-label="Расстановка ПК в аудитории"
    >
      <div className="flex flex-col gap-3 border-b border-line px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:px-5">
        <div>
          <p className="eyebrow">
            <Icon name="grid" size={14} />
            Расстановка ПК
          </p>
          <h3 className="mt-1 font-display text-[20px] font-bold leading-tight text-ink">
            Перетащите карточки по полю аудитории
          </h3>
          <p className="mt-1 max-w-[640px] text-[12px] leading-5 text-muted">
            Тяните ПК мышью или пальцем. Подпись меняется в списке справа.
            Координаты сохраняются в процентах, поэтому схема масштабируется.
            Обычные пользователи видят только финальную расстановку.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={reset}
            disabled={!dirty || saving}
            className="btn-outline h-10"
          >
            Сбросить
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!dirty || saving || changes.length === 0}
            className="btn-primary h-10"
          >
            {saving ? <Spinner size={15} /> : <Icon name="check" size={16} />}
            Сохранить
          </button>
        </div>
      </div>

      <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          <div ref={planRef} className="plan-surface">
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full"
              viewBox="0 0 500 400"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <pattern
                  id={patternId}
                  width="22"
                  height="22"
                  patternUnits="userSpaceOnUse"
                >
                  <circle cx="1.2" cy="1.2" r="1.1" fill="var(--plan-dot)" />
                </pattern>
              </defs>
              <rect width="500" height="400" fill={`url(#${patternId})`} />
              <rect
                x="150"
                y="10"
                width="200"
                height="40"
                rx="12"
                fill="var(--plan-desk)"
                stroke="var(--plan-desk-edge)"
              />
              <text
                x="250"
                y="35"
                textAnchor="middle"
                fill="var(--plan-hint)"
                fontSize="10"
                fontFamily="var(--font-sans)"
                fontWeight="700"
                letterSpacing="2"
              >
                ДОСКА / СВОБОДНАЯ ЗОНА
              </text>
            </svg>
            <span className="pointer-events-none absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-ink/[0.06] bg-surface/80 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.12em] text-muted backdrop-blur">
              <Icon name="monitor" size={11} />
              {stations.length} ПК
            </span>
            {stations.map((station) => {
              const isSelected = selectedId === station.id;
              const isDragging = draggingId === station.id;
              return (
                <button
                  key={station.id}
                  type="button"
                  className="ws-tile ws-tile-editable"
                  data-status={station.status}
                  data-selected={isSelected}
                  data-dragging={isDragging}
                  style={{ left: `${station.pos_x}%`, top: `${station.pos_y}%` }}
                  onPointerDown={(event) => startDrag(event, station)}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  aria-label={`${station.label}, ${station.pos_x}%, ${station.pos_y}%`}
                  title={`${station.label} · ${station.pos_x}%; ${station.pos_y}%`}
                >
                  <span
                    className={cn(
                      "absolute left-1.5 top-1.5 size-1.5 rounded-full",
                      STATUS_DOT[station.status],
                    )}
                  />
                  <span
                    className={cn(
                      "pointer-events-none relative flex items-center justify-center",
                      isSelected ? "text-brand" : "text-ink-soft/70",
                    )}
                  >
                    <Icon name="monitor" strokeWidth={1.7} className="ws-tile-icon" />
                  </span>
                  <span
                    className={cn(
                      "ws-tile-label pointer-events-none",
                      isSelected ? "text-brand" : "text-ink-soft/70",
                    )}
                  >
                    {station.label}
                  </span>
                </button>
              );
            })}
            {stations.length === 0 && (
              <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-[12px] text-muted">
                В этой аудитории пока нет ПК. Добавьте их кнопкой «Добавить ПК».
              </p>
            )}
          </div>
          <p className="mt-2.5 text-[11px] text-muted">
            {selected
              ? `Выбран ${selected.label}: X ${selected.pos_x}%, Y ${selected.pos_y}%`
              : "Нажмите на ПК, чтобы выбрать его и изменить название справа."}
            {dirty ? " · Есть несохранённые изменения" : ""}
          </p>
        </div>

        <div className="flex max-h-[460px] min-h-[220px] flex-col overflow-hidden rounded-lg border border-line bg-surface">
          <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
            <span className="text-[12px] font-semibold text-ink">Подписи ПК</span>
            <span className="font-mono text-[10px] text-muted">
              {stations.length} шт.
            </span>
          </div>
          {stations.length === 0 ? (
            <p className="px-3 py-6 text-center text-[12px] text-muted">
              Нет ПК для переименования.
            </p>
          ) : (
            <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
              {stations.map((station) => (
                <li
                  key={station.id}
                  className={cn(
                    "flex items-center gap-2 px-3 py-2",
                    selectedId === station.id && "bg-brand-soft",
                  )}
                >
                  <span
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      STATUS_DOT[station.status],
                    )}
                  />
                  <input
                    value={station.label}
                    onChange={(event) => updateLabel(station.id, event.target.value)}
                    onFocus={() => setSelectedId(station.id)}
                    maxLength={40}
                    disabled={saving}
                    className="field-input h-8 min-h-0 min-w-0 flex-1 px-2 py-1 text-[12px]"
                    aria-label={`Название ПК ${station.id}`}
                    placeholder="Название ПК"
                  />
                  <span className="shrink-0 font-mono text-[10px] text-muted">
                    {Math.round(station.pos_x)}; {Math.round(station.pos_y)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="border-t border-red/20 bg-red-soft px-4 py-3 text-[12px] leading-5 text-red sm:px-5"
        >
          {error}
        </p>
      )}
    </section>
  );
}
