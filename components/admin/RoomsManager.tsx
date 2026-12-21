"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { apiRequest } from "@/lib/client/api";
import { roomColorLabel } from "@/lib/domain/status";
import type {
  RoomIcon,
  RoomInput,
  RoomSummary,
  RoomsResponseData,
  SpecsProfileId,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const ICON_OPTIONS: Array<{ value: RoomIcon; label: string }> = [
  { value: "code", label: "Компьютерный класс" },
  { value: "terminal", label: "Терминалы" },
  { value: "network", label: "Сеть" },
  { value: "cpu", label: "Оборудование" },
];

const SPECS_OPTIONS: Array<{ value: SpecsProfileId; label: string }> = [
  { value: "informatics", label: "Информатика" },
  { value: "programming", label: "Программирование" },
  { value: "networks", label: "Сети и системы" },
  { value: "robotics", label: "Робототехника" },
];

interface RoomFormState {
  number: string;
  title: string;
  floor: string;
  icon: RoomIcon;
  specs_profile: SpecsProfileId;
  brand_color_1: string;
  brand_color_2: string;
  has_second_color: boolean;
  x: string;
  y: string;
  w: string;
  h: string;
  yellow_threshold: string;
  red_threshold: string;
}

function formFor(room: RoomSummary | null): RoomFormState {
  if (!room) {
    return {
      number: "",
      title: "",
      floor: "3",
      icon: "code",
      specs_profile: "informatics",
      brand_color_1: "#e6e1d8",
      brand_color_2: "#cfc9bd",
      has_second_color: true,
      x: "3",
      y: "5",
      w: "12",
      h: "20",
      yellow_threshold: "",
      red_threshold: "",
    };
  }
  return {
    number: room.number,
    title: room.title,
    floor: String(room.floor),
    icon: room.icon,
    specs_profile: room.specs_profile,
    brand_color_1: room.brand_color_1,
    brand_color_2: room.brand_color_2 ?? room.brand_color_1,
    has_second_color: room.brand_color_2 !== null,
    x: String(room.svg_coords.x),
    y: String(room.svg_coords.y),
    w: String(room.svg_coords.w),
    h: String(room.svg_coords.h),
    yellow_threshold: room.yellow_threshold === null ? "" : String(room.yellow_threshold),
    red_threshold: room.red_threshold === null ? "" : String(room.red_threshold),
  };
}

function RoomEditorModal({
  room,
  onClose,
  onSaved,
}: {
  room: RoomSummary | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState<RoomFormState>(() => formFor(room));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(formFor(room));
    setError(null);
  }, [room]);

  const update = <K extends keyof RoomFormState>(key: K, value: RoomFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setError(null);
    const payload: RoomInput = {
      number: form.number.trim(),
      title: form.title.trim(),
      floor: Number(form.floor),
      icon: form.icon,
      specs_profile: form.specs_profile,
      brand_color_1: form.brand_color_1,
      brand_color_2: form.has_second_color ? form.brand_color_2 : null,
      svg_coords: {
        x: Number(form.x),
        y: Number(form.y),
        w: Number(form.w),
        h: Number(form.h),
      },
      yellow_threshold:
        form.yellow_threshold.trim() === "" ? null : Number(form.yellow_threshold),
      red_threshold: form.red_threshold.trim() === "" ? null : Number(form.red_threshold),
    };
    if (!payload.number || !payload.title) {
      setError("Укажите номер и название аудитории.");
      return;
    }
    setSaving(true);
    try {
      await apiRequest<RoomSummary>(
        room ? `/api/admin/rooms/${room.id}` : "/api/admin/rooms",
        {
          method: room ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        },
      );
      toast({
        title: room ? "Аудитория обновлена" : "Аудитория добавлена",
        tone: "success",
      });
      onSaved();
      onClose();
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Не удалось сохранить аудиторию.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => {
        if (!saving) onClose();
      }}
      labelledBy="room-editor-title"
      className="max-w-[660px]"
    >
      <form onSubmit={(event) => void submit(event)} className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow">
              <Icon name="map" size={13} />
              Аудитория
            </p>
            <h2
              id="room-editor-title"
              className="mt-1.5 font-display text-[26px] font-bold leading-tight text-ink"
            >
              {room ? `Редактировать «${room.title}»` : "Новая аудитория"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="icon-button"
            aria-label="Закрыть"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="room-number" className="field-label">
              Внутренний номер
            </label>
            <input
              id="room-number"
              value={form.number}
              onChange={(event) => update("number", event.target.value)}
              maxLength={20}
              className="field-input"
              placeholder="1"
              required
            />
            <p className="mt-1 text-[11px] text-muted">
              Для сопоставления с планом; на карте показывается название.
            </p>
          </div>
          <div>
            <label htmlFor="room-floor" className="field-label">
              Этаж
            </label>
            <input
              id="room-floor"
              type="number"
              min={1}
              max={30}
              value={form.floor}
              onChange={(event) => update("floor", event.target.value)}
              className="field-input"
              required
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="room-title" className="field-label">
              Название
            </label>
            <input
              id="room-title"
              value={form.title}
              onChange={(event) => update("title", event.target.value)}
              maxLength={100}
              className="field-input"
              placeholder="Название аудитории"
              required
            />
          </div>
          <div>
            <label htmlFor="room-icon" className="field-label">
              Иконка на карте
            </label>
            <select
              id="room-icon"
              value={form.icon}
              onChange={(event) => update("icon", event.target.value as RoomIcon)}
              className="field-input select-field"
            >
              {ICON_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="room-specs" className="field-label">
              Профиль оборудования ПК
            </label>
            <select
              id="room-specs"
              value={form.specs_profile}
              onChange={(event) =>
                update("specs_profile", event.target.value as SpecsProfileId)
              }
              className="field-input select-field"
            >
              {SPECS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <p className="field-label">Фирменные цвета плашки аудитории</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-3 rounded-lg border border-line bg-cream/60 px-3 py-2.5">
                <input
                  type="color"
                  value={form.brand_color_1}
                  onChange={(event) => update("brand_color_1", event.target.value)}
                  className="h-9 w-12 cursor-pointer rounded border border-line bg-transparent"
                  aria-label="Основной цвет аудитории"
                />
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold text-ink">
                    Цвет 1
                  </span>
                  <span className="block font-mono text-[11px] text-muted">
                    {form.brand_color_1}
                  </span>
                </span>
              </label>
              <label className="flex items-center gap-3 rounded-lg border border-line bg-cream/60 px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={form.has_second_color}
                  onChange={(event) =>
                    update("has_second_color", event.target.checked)
                  }
                  className="size-4 accent-[var(--color-brand-solid)]"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[12px] font-semibold text-ink">
                    Градиент (второй цвет)
                  </span>
                  <span className="block font-mono text-[11px] text-muted">
                    {form.has_second_color ? form.brand_color_2 : "сплошная заливка"}
                  </span>
                </span>
                <input
                  type="color"
                  value={form.brand_color_2}
                  onChange={(event) => update("brand_color_2", event.target.value)}
                  disabled={!form.has_second_color}
                  className="h-9 w-12 cursor-pointer rounded border border-line bg-transparent disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Второй цвет аудитории"
                />
              </label>
            </div>
            <p className="mt-1.5 text-[11px] leading-5 text-muted">
              Это фирменный цвет аудитории, а не статус. Статус (зелёный /
              жёлтый / красный) показывается отдельной точкой и рамкой.
            </p>
          </div>
        </div>

        <div className="mt-5">
          <p className="field-label">Координаты на схеме (проценты от области)</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(
              [
                ["x", "X"],
                ["y", "Y"],
                ["w", "Ширина"],
                ["h", "Высота"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="block">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                  {label}
                </span>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={100}
                  value={form[key]}
                  onChange={(event) => update(key, event.target.value)}
                  className="field-input"
                  required
                />
              </label>
            ))}
          </div>
        </div>

        <div className="mt-5">
          <p className="field-label">Цветовая логика (пусто — глобальные пороги)</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[12px] text-ink-soft">
                Проблемных ПК до жёлтого
              </span>
              <input
                type="number"
                min={1}
                max={100}
                value={form.yellow_threshold}
                onChange={(event) => update("yellow_threshold", event.target.value)}
                className="field-input"
                placeholder="по умолчанию"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] text-ink-soft">
                Проблемных ПК до красного
              </span>
              <input
                type="number"
                min={1}
                max={100}
                value={form.red_threshold}
                onChange={(event) => update("red_threshold", event.target.value)}
                className="field-input"
                placeholder="по умолчанию"
              />
            </label>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red/25 bg-red-soft px-3 py-2.5 text-[12px] leading-5 text-red">
            {error}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="btn-outline"
          >
            Отмена
          </button>
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? <Spinner size={16} /> : <Icon name="check" size={16} />}
            Сохранить
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function RoomsManager() {
  const { toast } = useToast();
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<RoomSummary | "new" | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RoomSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<RoomsResponseData>("/api/rooms", {
        cache: "no-store",
      });
      setRooms(data.rooms);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Не удалось загрузить аудитории.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const deleteRoom = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/admin/rooms/${deleteTarget.id}`, { method: "DELETE" });
      toast({ title: `Аудитория ${deleteTarget.title} удалена`, tone: "success" });
      setDeleteTarget(null);
      await load();
    } catch (deleteError) {
      toast({
        title: "Не удалось удалить аудиторию",
        description:
          deleteError instanceof Error ? deleteError.message : "Попробуйте ещё раз.",
        tone: "error",
      });
    } finally {
      setDeleting(false);
    }
  };

  if (loading && rooms.length === 0) {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="panel p-5">
            <div className="skeleton h-5 w-28" />
            <div className="skeleton mt-3 h-4 w-40" />
            <div className="skeleton mt-6 h-9 w-full" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <section aria-label="Управление аудиториями">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">
            <Icon name="map" size={14} />
            Аудитории
          </p>
          <h2 className="mt-1.5 font-display text-[26px] font-bold text-ink sm:text-[30px]">
            Схема и аудитории
          </h2>
          <p className="mt-1.5 max-w-[600px] text-[13px] leading-5 text-muted">
            Название, фирменные цвета, этаж, координаты, иконка и индивидуальные
            пороги цвета. Изменения сразу видны на карте.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditor("new")}
          className="btn-primary shrink-0"
        >
          <Icon name="plus" size={16} />
          Добавить аудиторию
        </button>
      </div>

      {error && rooms.length === 0 ? (
        <div className="mt-5">
          <EmptyState
            icon="alertTriangle"
            tone="danger"
            title="Не удалось загрузить аудитории"
            description={error}
            action={
              <button type="button" onClick={() => void load()} className="btn-primary">
                <Icon name="refresh" size={16} />
                Попробовать снова
              </button>
            }
          />
        </div>
      ) : rooms.length === 0 ? (
        <div className="mt-5">
          <EmptyState
            icon="map"
            title="Аудиторий пока нет"
            description="Добавьте первую аудиторию — она появится на карте и в списке для выбора ПК."
          />
        </div>
      ) : (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {rooms.map((room) => (
            <article key={room.id} className="panel p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className="block size-11 shrink-0 rounded-lg border border-line"
                    style={{
                      background: `linear-gradient(135deg, ${room.brand_color_1}, ${room.brand_color_2 ?? room.brand_color_1})`,
                    }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-ink">
                      {room.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {room.floor} этаж · {room.total_workstations} ПК
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setEditor(room)}
                    className="icon-button"
                    aria-label={`Редактировать аудиторию ${room.title}`}
                    title="Редактировать"
                  >
                    <Icon name="edit" size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(room)}
                    className="icon-button text-red hover:bg-red-soft"
                    aria-label={`Удалить аудиторию ${room.title}`}
                    title="Удалить"
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-muted">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-semibold",
                    room.status_color === "green" && "bg-green-soft text-green",
                    room.status_color === "yellow" && "bg-amber-soft text-amber",
                    room.status_color === "red" && "bg-red-soft text-red",
                  )}
                >
                  <span className="size-1.5 rounded-full bg-current" />
                  {roomColorLabel(room.status_color)}
                </span>
                <span>{room.open_tickets_count} откр. заявок</span>
                <span>{room.affected_workstations_count} проблемных ПК</span>
              </div>

              <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-3 text-[11px]">
                <div>
                  <dt className="text-muted">Координаты</dt>
                  <dd className="mt-1 font-mono text-ink-soft">
                    {room.svg_coords.x}; {room.svg_coords.y}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Размер</dt>
                  <dd className="mt-1 font-mono text-ink-soft">
                    {room.svg_coords.w}×{room.svg_coords.h}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Пороги</dt>
                  <dd className="mt-1 text-ink-soft">
                    {room.yellow_threshold ?? "—"} / {room.red_threshold ?? "—"}
                  </dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      )}

      {editor !== null && (
        <RoomEditorModal
          room={editor === "new" ? null : editor}
          onClose={() => setEditor(null)}
          onSaved={() => void load()}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={`Удалить аудиторию ${deleteTarget?.title ?? ""}?`}
        description="Аудитория будет удалена вместе со всеми ПК, у которых нет заявок. Если есть история заявок, удаление будет отклонено."
        confirmLabel="Удалить"
        busy={deleting}
        onConfirm={() => void deleteRoom()}
        onClose={() => setDeleteTarget(null)}
      />
    </section>
  );
}
