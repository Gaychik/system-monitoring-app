"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { WorkstationPlanEditor } from "@/components/admin/WorkstationPlanEditor";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { apiRequest } from "@/lib/client/api";
import type {
  RoomDetail,
  RoomsResponseData,
  RoomSummary,
  Workstation,
  WorkstationCreateInput,
  WorkstationStatus,
  WorkstationUpdateInput,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS_META: Record<
  WorkstationStatus,
  { label: string; dot: string; text: string; soft: string }
> = {
  ok: { label: "Исправен", dot: "bg-green", text: "text-green", soft: "bg-green-soft" },
  warning: { label: "Есть заявка", dot: "bg-amber", text: "text-amber", soft: "bg-amber-soft" },
  broken: { label: "Требует внимания", dot: "bg-red", text: "text-red", soft: "bg-red-soft" },
};

interface StationForm {
  label: string;
  pos_x: string;
  pos_y: string;
  status: WorkstationStatus;
  api_url: string;
}

function formFor(station: Workstation | null): StationForm {
  return station
    ? {
        label: station.label,
        pos_x: String(station.pos_x),
        pos_y: String(station.pos_y),
        status: station.status,
        api_url: station.api_url ?? "",
      }
    : {
        label: "",
        pos_x: "50",
        pos_y: "50",
        status: "ok",
        api_url: "",
      };
}

function StationEditorModal({
  roomId,
  roomNumber,
  station,
  onClose,
  onSaved,
}: {
  roomId: number;
  roomNumber: string;
  station: Workstation | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState<StationForm>(() => formFor(station));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(formFor(station));
    setError(null);
  }, [station]);

  const update = <K extends keyof StationForm>(key: K, value: StationForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      const common: WorkstationUpdateInput = {
        label: form.label.trim(),
        pos_x: Number(form.pos_x),
        pos_y: Number(form.pos_y),
        status: form.status,
        api_url: form.api_url.trim() || null,
      };
      if (station) {
        await apiRequest<Workstation>(`/api/admin/workstations/${station.id}`, {
          method: "PATCH",
          body: JSON.stringify(common),
        });
      } else {
        const payload: WorkstationCreateInput = {
          room_id: roomId,
          label: common.label ?? "",
          pos_x: common.pos_x ?? 50,
          pos_y: common.pos_y ?? 50,
          status: common.status ?? "ok",
          api_url: common.api_url ?? null,
        };
        await apiRequest<Workstation>("/api/admin/workstations", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      toast({
        title: station ? "Компьютер обновлён" : "Компьютер добавлен",
        tone: "success",
      });
      onSaved();
      onClose();
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Не удалось сохранить компьютер.",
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
      labelledBy="station-editor-title"
      className="max-w-[560px]"
    >
      <form onSubmit={(event) => void submit(event)} className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow">
              <Icon name="monitor" size={13} />
              {roomNumber}
            </p>
            <h2
              id="station-editor-title"
              className="mt-1.5 font-display text-[26px] font-bold leading-tight text-ink"
            >
              {station ? `Редактировать ${station.label}` : "Новый компьютер"}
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
          <div className="sm:col-span-2">
            <label htmlFor="station-label" className="field-label">
              Метка
            </label>
            <input
              id="station-label"
              value={form.label}
              onChange={(event) => update("label", event.target.value)}
              maxLength={40}
              placeholder="PC-01"
              className="field-input"
              required
            />
          </div>
          <div>
            <label htmlFor="station-status" className="field-label">
              Статус
            </label>
            <select
              id="station-status"
              value={form.status}
              onChange={(event) =>
                update("status", event.target.value as WorkstationStatus)
              }
              className="field-input select-field"
            >
              {Object.entries(STATUS_META).map(([value, meta]) => (
                <option key={value} value={value}>
                  {meta.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span className="field-label">Координаты на плане, %</span>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="0.1"
                min={0}
                max={100}
                value={form.pos_x}
                onChange={(event) => update("pos_x", event.target.value)}
                className="field-input"
                aria-label="Координата X"
                required
              />
              <input
                type="number"
                step="0.1"
                min={0}
                max={100}
                value={form.pos_y}
                onChange={(event) => update("pos_y", event.target.value)}
                className="field-input"
                aria-label="Координата Y"
                required
              />
            </div>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="station-api" className="field-label">
              API-адрес ПК
            </label>
            <input
              id="station-api"
              value={form.api_url}
              onChange={(event) => update("api_url", event.target.value)}
              maxLength={255}
              placeholder="http://192.168.10.15:9100 или 192.168.10.15"
              className="field-input font-mono text-[12px]"
            />
            <p className="mt-1.5 text-[11px] leading-5 text-muted">
              Используется модулем мониторинга и ИИ-помощником. Поддерживается URL,
              IP или host:port.
            </p>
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

export function WorkstationsManager() {
  const { toast } = useToast();
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null);
  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingRoom, setLoadingRoom] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<Workstation | "new" | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Workstation | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadRooms = useCallback(async () => {
    setLoadingRooms(true);
    setError(null);
    try {
      const data = await apiRequest<RoomsResponseData>("/api/rooms", {
        cache: "no-store",
      });
      setRooms(data.rooms);
      setSelectedRoomId((current) => {
        if (current && data.rooms.some((item) => item.id === current)) return current;
        return data.rooms[0]?.id ?? null;
      });
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Не удалось загрузить аудитории.",
      );
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  const loadRoom = useCallback(async (roomId: number) => {
    setLoadingRoom(true);
    try {
      const data = await apiRequest<RoomDetail>(`/api/rooms/${roomId}`, {
        cache: "no-store",
      });
      setRoom(data);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Не удалось загрузить компьютеры.",
      );
      setRoom(null);
    } finally {
      setLoadingRoom(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  useEffect(() => {
    if (selectedRoomId === null) {
      setRoom(null);
      return;
    }
    void loadRoom(selectedRoomId);
  }, [selectedRoomId, loadRoom]);

  const refresh = async () => {
    await loadRooms();
    if (selectedRoomId !== null) await loadRoom(selectedRoomId);
  };

  const deleteWorkstation = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/admin/workstations/${deleteTarget.id}`, {
        method: "DELETE",
      });
      toast({ title: `${deleteTarget.label} удалён`, tone: "success" });
      setDeleteTarget(null);
      await refresh();
    } catch (deleteError) {
      toast({
        title: "Не удалось удалить компьютер",
        description:
          deleteError instanceof Error ? deleteError.message : "Попробуйте ещё раз.",
        tone: "error",
      });
    } finally {
      setDeleting(false);
    }
  };

  const selectedRoom = rooms.find((item) => item.id === selectedRoomId) ?? null;
  const stations = room?.workstations ?? [];

  return (
    <section aria-label="Управление компьютерами">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">
            <Icon name="monitor" size={14} />
            Компьютеры
          </p>
          <h2 className="mt-1.5 font-display text-[26px] font-bold text-ink sm:text-[30px]">
            Рабочие места
          </h2>
          <p className="mt-1.5 max-w-[600px] text-[13px] leading-5 text-muted">
            Расстановка ПК перетаскиванием, подписи, координаты, статус и
            API-адрес каждого ПК. Изменения сразу применяются на схеме
            аудитории.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label htmlFor="station-room" className="sr-only">
            Аудитория
          </label>
          <select
            id="station-room"
            value={selectedRoomId ?? ""}
            onChange={(event) =>
              setSelectedRoomId(event.target.value ? Number(event.target.value) : null)
            }
            disabled={rooms.length === 0}
            className="field-input select-field h-11 py-0 sm:w-[230px]"
          >
            {rooms.length === 0 && <option value="">Нет аудиторий</option>}
            {rooms.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setEditor("new")}
            disabled={selectedRoomId === null}
            className="btn-primary shrink-0"
          >
            <Icon name="plus" size={16} />
            Добавить ПК
          </button>
        </div>
      </div>

      {selectedRoomId !== null && room && !loadingRoom && (
        <WorkstationPlanEditor
          key={`${room.id}:${room.workstations.length}`}
          room={room}
          onSaved={refresh}
        />
      )}

      {loadingRooms ? (
        <div className="panel mt-5 p-5">
          <div className="skeleton h-6 w-40" />
          <div className="mt-4 space-y-3">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="skeleton h-10 w-full" />
            ))}
          </div>
        </div>
      ) : rooms.length === 0 ? (
        <div className="mt-5">
          <EmptyState
            icon="monitor"
            title="Сначала добавьте аудиторию"
            description="Компьютеры создаются внутри аудитории. Откройте раздел «Аудитории» и добавьте первую."
          />
        </div>
      ) : (
        <div className="panel mt-5 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
            <div>
              <p className="text-[13px] font-semibold text-ink">
                {selectedRoom ? selectedRoom.title : "Аудитория"}
              </p>
              <p className="mt-0.5 text-[11px] text-muted">
                {stations.length} компьютеров
                {selectedRoom ? ` · ${selectedRoom.affected_workstations_count} проблемных` : ""}
              </p>
            </div>
            {loadingRoom && <Spinner size={16} />}
            {error && <p className="text-[12px] text-red">{error}</p>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left">
              <thead className="border-b border-line bg-cream/60">
                <tr className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                  <th className="px-4 py-3">ПК</th>
                  <th className="px-4 py-3">Статус</th>
                  <th className="px-4 py-3">Координаты</th>
                  <th className="px-4 py-3">API-адрес</th>
                  <th className="px-4 py-3">QR-токен</th>
                  <th className="px-4 py-3 text-right">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {stations.map((station) => {
                  const meta = STATUS_META[station.status];
                  return (
                    <tr key={station.id} className="text-[12px] text-ink-soft">
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-2 font-mono font-semibold text-ink">
                          <Icon name="monitor" size={15} className="text-muted" />
                          {station.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-semibold", meta.soft, meta.text)}>
                          <span className={cn("size-1.5 rounded-full", meta.dot)} />
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-muted">
                        {station.pos_x}; {station.pos_y}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-muted">
                        {station.api_url ?? "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-[10px] text-muted">
                        {station.qr_token}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditor(station)}
                            className="icon-button size-8"
                            aria-label={`Редактировать ${station.label}`}
                            title="Редактировать"
                          >
                            <Icon name="edit" size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(station)}
                            className="icon-button size-8 text-red hover:bg-red-soft"
                            aria-label={`Удалить ${station.label}`}
                            title="Удалить"
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!loadingRoom && stations.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[12px] text-muted">
                      В этой аудитории пока нет компьютеров. Добавьте первый ПК.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editor !== null && selectedRoomId !== null && selectedRoom && (
        <StationEditorModal
          roomId={selectedRoomId}
          roomNumber={selectedRoom.title}
          station={editor === "new" ? null : editor}
          onClose={() => setEditor(null)}
          onSaved={() => void refresh()}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={`Удалить ${deleteTarget?.label ?? "компьютер"}?`}
        description="Компьютер исчезнет со схемы аудитории. Если у него есть заявки или статистика, удаление будет отклонено."
        confirmLabel="Удалить"
        busy={deleting}
        onConfirm={() => void deleteWorkstation()}
        onClose={() => setDeleteTarget(null)}
      />
    </section>
  );
}
