"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FLOORPLAN } from "@/config/floorplan";
import { FloorPlan } from "@/components/map/FloorPlan";
import { QrScannerModal } from "@/components/qr/QrScannerModal";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Spinner } from "@/components/ui/Spinner";
import { apiRequest } from "@/lib/client/api";
import { roomColorLabel } from "@/lib/domain/status";
import type { RoomSummary, RoomsResponseData, SystemSettings } from "@/lib/types";
import { cn, plural } from "@/lib/utils";

function MapSkeleton() {
  return (
    <div className="mt-7 animate-fade-up space-y-5">
      <div className="panel p-3 sm:p-5">
        <div className="flex items-center justify-between px-2 pb-4 pt-2">
          <div>
            <div className="skeleton h-3 w-24" />
            <div className="skeleton mt-2 h-6 w-44" />
          </div>
          <div className="skeleton size-10 rounded-xl" />
        </div>
        <div className="floorplan-shell relative aspect-[1000/420] overflow-hidden rounded-lg border border-line">
          <div className="absolute inset-x-[3%] top-[5%] grid h-[26%] grid-cols-6 gap-[1%]">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="skeleton h-full rounded-lg" />
            ))}
          </div>
          <div className="absolute inset-x-[3%] bottom-[13%] grid h-[28%] grid-cols-9 gap-[1%]">
            {Array.from({ length: 9 }, (_, index) => (
              <div key={index} className="skeleton h-full rounded-lg" />
            ))}
          </div>
        </div>
        <div className="flex gap-4 px-2 pb-1 pt-4">
          <div className="skeleton h-4 w-24" />
          <div className="skeleton h-4 w-24" />
          <div className="skeleton h-4 w-24" />
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="skeleton h-[260px] self-start rounded-xl" />
        <div className="panel p-5">
          <div className="skeleton h-5 w-32" />
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="flex items-center gap-3">
                <div className="skeleton size-11 rounded-xl" />
                <div className="flex-1">
                  <div className="skeleton h-3.5 w-32" />
                  <div className="skeleton mt-2 h-3 w-24" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const LEGEND = [
  { color: "green", label: "Всё исправно" },
  { color: "yellow", label: "Есть заявки" },
  { color: "red", label: "Нужна помощь" },
] as const;

export function MapExperience() {
  const router = useRouter();
  const [data, setData] = useState<RoomsResponseData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [floorId, setFloorId] = useState(FLOORPLAN.floors[0]?.id ?? "");
  const [refreshSeconds, setRefreshSeconds] = useState(30);

  const load = useCallback(async (silent = false) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
      setError(null);
    }
    try {
      const response = await apiRequest<RoomsResponseData>("/api/rooms", {
        cache: "no-store",
      });
      setData(response);
      setError(null);
    } catch (loadError) {
      if (!silent) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Не удалось загрузить карту аудиторий.",
        );
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void apiRequest<SystemSettings>("/api/settings/public", { cache: "no-store" })
      .then((settings) => {
        if (
          typeof settings.map_refresh_seconds === "number" &&
          settings.map_refresh_seconds >= 10
        ) {
          setRefreshSeconds(settings.map_refresh_seconds);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, Math.max(10, refreshSeconds) * 1000);
    return () => window.clearInterval(interval);
  }, [load, refreshSeconds]);

  const floors = useMemo(() => {
    const rooms = data?.rooms ?? [];
    const roomFloors = [...new Set(rooms.map((room) => room.floor))].sort(
      (a, b) => a - b,
    );
    if (roomFloors.length === 0) {
      return FLOORPLAN.floors.map((configFloor) => ({
        id: configFloor.id,
        number: configFloor.number,
        title: configFloor.title,
        subtitle: configFloor.subtitle,
        aspect_ratio: configFloor.aspect_ratio,
        zones: configFloor.zones,
        rooms: [] as RoomSummary[],
      }));
    }
    return roomFloors.map((number) => {
      const configFloor = FLOORPLAN.floors.find((item) => item.number === number);
      return {
        id: configFloor?.id ?? `floor-${number}`,
        number,
        title: configFloor?.title ?? `${number} этаж`,
        subtitle: configFloor?.subtitle ?? "Учебный этаж",
        aspect_ratio: configFloor?.aspect_ratio ?? "1000 / 640",
        zones: configFloor?.zones ?? [],
        rooms: rooms
          .filter((room) => room.floor === number)
          .sort((a, b) => a.number.localeCompare(b.number, "ru")),
      };
    });
  }, [data]);
  const floor = floors.find((item) => item.id === floorId) ?? floors[0];
  const orderedRooms = useMemo(() => {
    return floors.flatMap((item) => item.rooms);
  }, [floors]);

  const meta = data?.meta;

  return (
    <main id="main-content" className="container-app pb-12 pt-7 sm:pt-9">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-[680px]">
          <p className="eyebrow">
            <Icon name="map" size={14} />
            Карта академии
          </p>
          <h1 className="mt-2.5 font-display text-[34px] font-bold leading-[1.05] tracking-[-0.02em] text-ink sm:text-[44px] xl:text-[50px]">
            Найдите свою аудиторию
          </h1>
          <p className="mt-3 max-w-[560px] text-pretty text-[14px] leading-6 text-muted">
            Зелёные аудитории в порядке, жёлтые — с открытыми заявками, красные
            требуют внимания. Нажмите на аудиторию, чтобы выбрать ПК и описать
            проблему.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          className="btn-brand h-11 w-full shrink-0 px-5 sm:w-auto"
          aria-haspopup="dialog"
        >
          <Icon name="qr" size={19} />
          Сканировать QR на мониторе
        </button>
      </div>

      {loading && !data ? (
        <MapSkeleton />
      ) : error && !data ? (
        <div className="mt-7">
          <EmptyState
            icon="alertTriangle"
            title="Карта пока не загрузилась"
            description={error}
            action={
              <button type="button" onClick={() => void load()} className="btn-primary">
                <Icon name="refresh" size={17} />
                Попробовать снова
              </button>
            }
          />
        </div>
      ) : !data || data.rooms.length === 0 ? (
        <div className="mt-7">
          <EmptyState
            icon="map"
            title="Аудиторий пока нет"
            description="Как только администратор добавит аудитории и компьютеры, они появятся на этой карте."
          />
        </div>
      ) : (
        <div className="mt-7 animate-fade-up space-y-5">
          <section className="panel min-w-0 p-3 sm:p-5" aria-label="Схема этажа">
            <div className="flex flex-wrap items-start justify-between gap-3 px-1.5 pb-4 pt-1.5 sm:px-2">
              <div>
                <p className="eyebrow">
                  <Icon name="monitor" size={14} />
                  Схема этажа
                </p>
                <h2 className="mt-1.5 font-display text-[24px] font-bold tracking-[-0.01em] text-ink sm:text-[27px]">
                  {floor?.title ?? "Этаж"}
                </h2>
                <p className="mt-0.5 text-[12px] text-muted">
                  {FLOORPLAN.building} · {floor?.subtitle ?? FLOORPLAN.subtitle}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {floors.length > 1 && (
                  <div className="mr-1 flex rounded-full bg-paper p-1">
                    {floors.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setFloorId(item.id)}
                        aria-pressed={floor?.id === item.id}
                        className={cn(
                          "rounded-full px-3 py-1.5 text-[11px] font-bold transition",
                          floor?.id === item.id
                            ? "bg-surface text-ink shadow-sm"
                            : "text-muted hover:text-ink",
                        )}
                      >
                        {item.title}
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => void load(true)}
                  disabled={refreshing}
                  className="icon-button"
                  aria-label="Обновить карту"
                  title="Обновить карту"
                >
                  {refreshing ? <Spinner size={17} /> : <Icon name="refresh" size={17} />}
                </button>
              </div>
            </div>

            {floor && (
              <FloorPlan
                aspectRatio={floor.aspect_ratio}
                rooms={floor.rooms}
                zones={floor.zones}
                onRoomClick={(roomId) => router.push(`/rooms/${roomId}`)}
              />
            )}

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1.5 pb-1 pt-4 sm:px-2">
              {LEGEND.map((item) => (
                <span
                  key={item.color}
                  className="inline-flex items-center gap-2 text-[11px] font-semibold text-muted"
                >
                  <span
                    className={cn(
                      "size-2.5 rounded-full",
                      item.color === "green" && "bg-green",
                      item.color === "yellow" && "bg-amber",
                      item.color === "red" && "bg-red",
                    )}
                  />
                  {item.label}
                </span>
              ))}
              <span className="ml-auto hidden text-[11px] text-muted lg:inline">
                Обновляется автоматически
              </span>
            </div>
          </section>

          <div className="grid min-w-0 gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
            <div className="panel self-start overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                  Статус корпуса
                </p>
                <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-muted">
                  <span className="size-1.5 rounded-full bg-green" />
                  Обновляется
                </span>
              </div>
              <div className="px-5 py-5">
                <div className="flex items-end gap-2.5">
                  <span className="font-display text-[56px] font-bold leading-[0.85] tracking-[-0.02em] text-ink">
                    {meta?.open_tickets ?? 0}
                  </span>
                  <span className="pb-1 text-[12px] leading-4 text-muted">
                    {plural(
                      meta?.open_tickets ?? 0,
                      "открытая заявка",
                      "открытые заявки",
                      "открытых заявок",
                    )}
                  </span>
                </div>
                <p className="mt-4 text-[12px] leading-5 text-muted">
                  {meta && meta.open_tickets > 0
                    ? "Администратор уже видит эти заявки и разбирается с ними."
                    : "Открытых заявок нет — техника в порядке."}
                </p>
                <div className="mt-5 grid grid-cols-3 divide-x divide-line border-t border-line pt-4">
                  {[
                    { color: "green", count: meta?.green ?? 0, label: "В порядке" },
                    { color: "yellow", count: meta?.yellow ?? 0, label: "С заявками" },
                    { color: "red", count: meta?.red ?? 0, label: "Критично" },
                  ].map((tile) => (
                    <div key={tile.color} className="px-3 first:pl-0 last:pr-0">
                      <span
                        className={cn(
                          "block size-2 rounded-full",
                          tile.color === "green" && "bg-green",
                          tile.color === "yellow" && "bg-amber",
                          tile.color === "red" && "bg-red",
                        )}
                      />
                      <p className="mt-2 font-display text-[24px] font-bold leading-none text-ink">
                        {tile.count}
                      </p>
                      <p className="mt-1.5 truncate text-[10px] font-medium text-muted">
                        {tile.label}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="panel flex flex-col overflow-hidden p-4 sm:p-5 lg:max-h-[560px]">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
                  Аудитории
                </h2>
                <span className="rounded-full bg-paper px-2.5 py-1 font-mono text-[10px] font-semibold text-muted">
                  {orderedRooms.length}
                </span>
              </div>
              <div className="mt-2 min-h-0 flex-1 divide-y divide-ink/[0.05] lg:overflow-y-auto">
                {orderedRooms.map((room) => (
                  <Link
                    key={room.id}
                    href={`/rooms/${room.id}`}
                  className="group flex items-center gap-3 rounded-lg px-1.5 py-2.5 transition hover:bg-cream"
                  >
                    <span
                      className="block size-11 shrink-0 rounded-lg border border-line transition group-hover:border-brand/30"
                      style={{
                        background: `linear-gradient(135deg, ${room.brand_color_1}, ${room.brand_color_2 ?? room.brand_color_1})`,
                      }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-bold text-ink">
                         {room.title}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            room.status_color === "green" && "bg-green",
                            room.status_color === "yellow" && "bg-amber",
                            room.status_color === "red" && "bg-red",
                          )}
                        />
                        {roomColorLabel(room.status_color)}
                        <span className="text-muted/50">·</span>
                        {room.total_workstations} ПК
                      </span>
                    </span>
                    <Icon
                      name="chevronRight"
                      size={16}
                      className="shrink-0 text-muted/40 transition group-hover:translate-x-0.5 group-hover:text-brand"
                    />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <QrScannerModal open={scannerOpen} onClose={() => setScannerOpen(false)} />
    </main>
  );
}
