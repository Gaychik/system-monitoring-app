"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Spinner } from "@/components/ui/Spinner";
import { TicketCard } from "@/components/tickets/TicketCard";
import { TicketDetailsModal } from "@/components/tickets/TicketDetailsModal";
import { apiRequest } from "@/lib/client/api";
import type { Ticket, TicketStats, TicketsResponseData } from "@/lib/types";
import { cn } from "@/lib/utils";

type Filter = "all" | "active" | "resolved";

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: "all", label: "Все" },
  { value: "active", label: "Активные" },
  { value: "resolved", label: "Решённые" },
];

function TicketsSkeleton() {
  return (
    <>
      <div className="mt-6 flex gap-2">
        <div className="skeleton h-10 w-24 rounded-full" />
        <div className="skeleton h-10 w-28 rounded-full" />
        <div className="skeleton h-10 w-28 rounded-full" />
      </div>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="panel p-5">
            <div className="skeleton h-4 w-28" />
            <div className="mt-4 flex gap-3">
              <div className="skeleton size-12 rounded-2xl" />
              <div className="flex-1">
                <div className="skeleton h-4 w-4/5" />
                <div className="skeleton mt-2 h-4 w-3/5" />
              </div>
            </div>
            <div className="mt-5 flex items-center gap-2.5 border-t border-ink/[0.05] pt-4">
              <div className="skeleton size-8 rounded-full" />
              <div className="skeleton h-4 w-32" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export function TicketsExperience() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [meta, setMeta] = useState<TicketStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);

  const load = useCallback(async (silent = false) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
      setError(null);
    }
    try {
      const data = await apiRequest<TicketsResponseData>(
        "/api/tickets?scope=mine",
        { cache: "no-store" },
      );
      setTickets(data.tickets);
      setMeta(data.meta);
      setError(null);
    } catch (loadError) {
      if (!silent) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Не удалось загрузить заявки.",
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
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, 20_000);
    return () => window.clearInterval(interval);
  }, [load]);

  useEffect(() => {
    if (selectedTicketId === null) return;
    if (!tickets.some((ticket) => ticket.id === selectedTicketId)) {
      setSelectedTicketId(null);
    }
  }, [tickets, selectedTicketId]);

  const filteredTickets = useMemo(() => {
    if (filter === "active") {
      return tickets.filter(
        (ticket) => ticket.status === "new" || ticket.status === "in_progress",
      );
    }
    if (filter === "resolved") {
      return tickets.filter((ticket) => ticket.status === "resolved");
    }
    return tickets;
  }, [filter, tickets]);

  const selectedTicket =
    selectedTicketId === null
      ? null
      : tickets.find((ticket) => ticket.id === selectedTicketId) ?? null;

  const counts: Record<Filter, number> = {
    all: meta?.total ?? tickets.length,
    active: (meta?.new ?? 0) + (meta?.in_progress ?? 0),
    resolved: meta?.resolved ?? 0,
  };

  return (
    <main className="container-app pb-12 pt-7 sm:pt-9">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-[650px]">
          <p className="eyebrow">
            <Icon name="tickets" size={14} />
            История обращений
          </p>
          <h1 className="mt-2.5 text-balance font-display text-[34px] font-bold leading-[1.05] tracking-[-0.02em] text-ink sm:text-[44px] xl:text-[50px]">
            Мои заявки
          </h1>
          <p className="mt-3 max-w-[620px] text-[14px] leading-6 text-muted">
            Здесь видно, что происходит с вашими обращениями. Статус обновляется
            автоматически, когда администратор берёт заявку в работу или закрывает её.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={refreshing}
            className="btn-outline h-11 px-3.5"
            aria-label="Обновить список заявок"
            title="Обновить"
          >
            {refreshing ? <Spinner size={17} /> : <Icon name="refresh" size={17} />}
          </button>
          <Link href="/map" className="btn-brand h-11 px-4">
            <Icon name="plus" size={17} />
            Новая заявка
          </Link>
        </div>
      </div>

      {loading && tickets.length === 0 ? (
        <TicketsSkeleton />
      ) : error && tickets.length === 0 ? (
        <div className="mt-7">
          <EmptyState
            icon="alertTriangle"
            tone="danger"
            title="Не удалось загрузить заявки"
            description={error}
            action={
              <button type="button" onClick={() => void load()} className="btn-primary">
                <Icon name="refresh" size={16} />
                Попробовать снова
              </button>
            }
          />
        </div>
      ) : tickets.length === 0 ? (
        <div className="mt-7">
          <EmptyState
            icon="checkCircle"
            tone="brand"
            title="Пока всё исправно"
            description="У вас ещё нет заявок. Если компьютер или оборудование в аудитории подведёт — выберите ПК на карте и опишите проблему, мы подключимся."
            action={
              <Link href="/map" className="btn-primary">
                <Icon name="map" size={16} />
                Перейти к карте
              </Link>
            }
          />
        </div>
      ) : (
        <>
          <div
            className="mt-6 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl border border-line bg-surface p-1 shadow-sm"
            role="group"
            aria-label="Фильтр по статусу"
          >
            {FILTERS.map((item) => {
              const active = filter === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setFilter(item.value)}
                  aria-pressed={active}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-[12px] font-bold transition-all duration-200",
                    active
                      ? "bg-night text-white shadow-[0_8px_18px_-10px_rgba(12,18,32,0.6)]"
                      : "text-muted hover:bg-cream hover:text-ink",
                  )}
                >
                  {item.label}
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 font-mono text-[9px]",
                      active ? "bg-white/10 text-white/65" : "bg-paper text-muted",
                    )}
                  >
                    {counts[item.value]}
                  </span>
                </button>
              );
            })}
          </div>

          {filteredTickets.length === 0 ? (
            <div className="mt-5">
              <EmptyState
                icon="filter"
                title="В этой категории пока пусто"
                description="Попробуйте выбрать другой фильтр или посмотреть все ваши обращения."
                action={
                  <button
                    type="button"
                    onClick={() => setFilter("all")}
                    className="btn-outline"
                  >
                    Показать все заявки
                  </button>
                }
              />
            </div>
          ) : (
            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              {filteredTickets.map((ticket) => (
                <TicketCard
                  key={ticket.id}
                  ticket={ticket}
                  onOpen={() => setSelectedTicketId(ticket.id)}
                />
              ))}
            </div>
          )}
        </>
      )}

      <TicketDetailsModal
        open={selectedTicket !== null}
        ticket={selectedTicket}
        onClose={() => setSelectedTicketId(null)}
      />
    </main>
  );
}
