"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AdminExperience } from "@/components/admin/AdminExperience";
import { TicketCard } from "@/components/tickets/TicketCard";
import { TicketDetailsModal } from "@/components/tickets/TicketDetailsModal";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { ProviderMark } from "@/components/ui/ProviderMark";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { apiRequest } from "@/lib/client/api";
import { roleLabel } from "@/lib/domain/user";
import type { Provider, SessionUser, Ticket, TicketStats } from "@/lib/types";
import { cn, formatDateTime, plural } from "@/lib/utils";

interface ProfileExperienceProps {
  user: SessionUser;
  tickets: Ticket[];
  meta: TicketStats;
}

type HistoryFilter = "all" | "active" | "resolved";

const HISTORY_FILTERS: Array<{ value: HistoryFilter; label: string }> = [
  { value: "all", label: "Все" },
  { value: "active", label: "Активные" },
  { value: "resolved", label: "Решённые" },
];

function messengerValue(user: SessionUser, provider: Provider): string | null {
  const id = provider === "telegram" ? user.telegram_id : user.max_id;
  if (!id) return null;
  return user.username ? `@${user.username}` : id;
}

function MessengerRow({
  provider,
  user,
}: {
  provider: Provider;
  user: SessionUser;
}) {
  const label = provider === "telegram" ? "Telegram" : "Max";
  const value = messengerValue(user, provider);
  return (
    <div className="flex items-center gap-3 rounded-lg border border-line bg-cream/60 px-3.5 py-3">
      <ProviderMark provider={provider} size={36} />
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] font-semibold text-ink">{label}</span>
        <span className="mt-0.5 block truncate font-mono text-[11px] text-muted">
          {value ?? "не привязан"}
        </span>
      </span>
      <span
        className={cn(
          "size-2 shrink-0 rounded-full",
          value ? "bg-green" : "bg-line",
        )}
        aria-label={value ? "Привязан" : "Не привязан"}
        role="img"
      />
    </div>
  );
}

function StatTile({
  label,
  value,
  note,
  tone = "default",
}: {
  label: string;
  value: number;
  note?: string;
  tone?: "default" | "amber" | "green" | "muted";
}) {
  return (
    <div className="flex flex-col justify-between gap-2 px-4 py-3.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
        {label}
      </p>
      <p
        className={cn(
          "font-display text-[30px] leading-none tracking-[-0.02em] text-ink",
          tone === "amber" && "text-amber",
          tone === "green" && "text-green",
          tone === "muted" && "text-muted",
        )}
      >
        {value}
      </p>
      {note && <p className="text-[11px] text-muted">{note}</p>}
    </div>
  );
}

export function ProfileExperience({ user, tickets, meta }: ProfileExperienceProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const deleteProfile = async () => {
    if (deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiRequest("/api/users/me", { method: "DELETE" });
      toast({ title: "Профиль удалён", tone: "success" });
      setDeleteOpen(false);
      router.replace("/login");
      router.refresh();
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : "Не удалось удалить профиль. Попробуйте ещё раз.",
      );
    } finally {
      setDeleting(false);
    }
  };

  const activeCount = meta.new + meta.in_progress;
  const counts: Record<HistoryFilter, number> = {
    all: tickets.length,
    active: activeCount,
    resolved: meta.resolved,
  };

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

  return (
    <div className="container-app pb-16 pt-8 sm:pt-10">
      <div className="max-w-[760px]">
        <p className="eyebrow">
          <Icon name="user" size={14} />
          Личный кабинет
        </p>
        <h1 className="mt-2.5 font-display text-[34px] leading-[1.05] tracking-[-0.02em] text-ink sm:text-[44px]">
          {user.role === "admin" ? "Профиль администратора" : "Профиль пользователя"}
        </h1>
        <p className="mt-3 max-w-[620px] text-[14px] leading-6 text-muted">
          {user.role === "admin"
            ? "Данные вашей учётной записи, личная история обращений и панель управления заявками академии."
            : "Данные вашей учётной записи, привязанные мессенджеры и история обращений с актуальными статусами."}
        </p>
      </div>

      <div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(340px,0.7fr)]">
        <section className="panel overflow-hidden" aria-label="Данные профиля">
          <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
            <Avatar
              initials={user.initials}
              size="lg"
              tone={user.role === "admin" ? "admin" : "brand"}
            />
            <div className="min-w-0 flex-1">
              <p className="text-[20px] font-bold leading-tight text-ink">
                {user.display_name}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold",
                    user.role === "admin"
                      ? "border-night/20 bg-night text-white"
                      : "border-line bg-cream text-ink-soft",
                  )}
                >
                  <Icon
                    name={user.role === "admin" ? "admin" : "user"}
                    size={12}
                  />
                  {roleLabel(user.role)}
                </span>
                {user.role === "student" && user.group_name && (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-cream px-2 py-1 text-[11px] font-semibold text-ink-soft">
                    <Icon name="users" size={12} />
                    {user.group_name}
                  </span>
                )}
                {user.username && (
                  <span className="text-[12px] text-muted">@{user.username}</span>
                )}
              </div>
            </div>
            <span
              className="hidden rounded-md border border-line px-2.5 py-1.5 font-mono text-[11px] text-muted sm:block"
              title="Идентификатор пользователя в системе"
            >
              ID {user.id}
            </span>
          </div>

          <dl className="grid gap-x-8 gap-y-4 border-t border-line px-5 py-5 sm:grid-cols-2 sm:px-6">
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                Фамилия и имя
              </dt>
              <dd className="mt-1 text-[13px] font-semibold text-ink">
                {user.last_name} {user.first_name}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                {user.role === "student" ? "Группа" : "Роль"}
              </dt>
              <dd className="mt-1 text-[13px] font-semibold text-ink">
                {user.role === "student"
                  ? user.group_name ?? "не указана"
                  : roleLabel(user.role)}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                В сервисе с
              </dt>
              <dd className="mt-1 text-[13px] font-semibold text-ink">
                {formatDateTime(user.created_at)}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                Профиль
              </dt>
              <dd className="mt-1 inline-flex items-center gap-1.5 text-[13px] font-semibold text-green">
                <Icon name="checkCircle" size={14} />
                Заполнен
              </dd>
            </div>
          </dl>

          <div className="border-t border-line px-5 py-5 sm:px-6">
            <h2 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
              Привязанные мессенджеры
            </h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <MessengerRow provider="telegram" user={user} />
              <MessengerRow provider="max" user={user} />
            </div>
            <p className="mt-3 text-[11px] leading-5 text-muted">
              Вход выполняется подтверждением в мессенджере. Пароль не нужен.
            </p>
          </div>
        </section>

        <aside className="flex min-w-0 flex-col gap-5">
          <section className="panel overflow-hidden" aria-label="Статистика заявок">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <h2 className="text-[12px] font-semibold text-ink">Ваши обращения</h2>
              <Link
                href="/tickets"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline"
              >
                Все заявки
                <Icon name="chevronRight" size={12} />
              </Link>
            </div>
            <div className="grid grid-cols-2 divide-x divide-y divide-line">
              <StatTile label="Всего" value={meta.total} />
              <StatTile label="Активные" value={activeCount} tone="amber" />
              <StatTile label="Решённые" value={meta.resolved} tone="green" />
              <StatTile
                label="Без заявки"
                value={meta.prevented}
                note="решено без заявки"
                tone="muted"
              />
            </div>
          </section>

          <section className="panel p-5">
            <p className="flex items-start gap-2.5 text-[12px] leading-5 text-muted">
              <Icon name="info" size={15} className="mt-0.5 shrink-0 text-brand" />
              История обновляется после действий администратора: статус заявки и
              цвет аудитории на карте меняются автоматически.
            </p>
            <Link
              href={user.role === "admin" ? "/admin" : "/map"}
              className="btn-outline mt-4 w-full"
            >
              <Icon name={user.role === "admin" ? "admin" : "map"} size={16} />
              {user.role === "admin" ? "Открыть админ-панель" : "Перейти к карте"}
            </Link>
          </section>
        </aside>
      </div>

      <section
        className="panel mt-5 border-red/20 p-5 sm:p-6"
        aria-label="Удаление профиля"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-[620px]">
            <p className="eyebrow text-red">
              <Icon name="alertTriangle" size={14} />
              Опасная зона
            </p>
            <h2 className="mt-1.5 font-display text-[22px] font-bold leading-tight text-ink">
              Удаление профиля
            </h2>
            <p className="mt-1.5 text-[12px] leading-5 text-muted">
              Профиль и все ваши заявки будут удалены без возможности
              восстановления.
              {user.role === "admin" &&
                " После удаления вы потеряете доступ к админ-панели. Если вы последний администратор, удаление будет запрещено."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDeleteError(null);
              setDeleteOpen(true);
            }}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-red/30 bg-red-soft px-4 text-[13px] font-semibold text-red transition hover:border-red/50 hover:bg-red/10"
          >
            <Icon name="trash" size={16} />
            Удалить профиль
          </button>
        </div>
      </section>

      <section className="mt-10" aria-labelledby="profile-history-title">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">
              <Icon name="tickets" size={14} />
              История обращений
            </p>
            <h2
              id="profile-history-title"
              className="mt-1.5 font-display text-[26px] leading-tight tracking-[-0.02em] text-ink sm:text-[30px]"
            >
              Ваши заявки
            </h2>
          </div>
          {tickets.length > 0 && (
            <div
              role="group"
              aria-label="Фильтр истории заявок"
              className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg border border-line bg-surface p-1"
            >
              {HISTORY_FILTERS.map((item) => {
                const active = filter === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setFilter(item.value)}
                    aria-pressed={active}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-1.5 text-[12px] font-semibold transition",
                      active
                        ? "bg-night text-white"
                        : "text-muted hover:bg-cream hover:text-ink",
                    )}
                  >
                    {item.label}
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 font-mono text-[9px]",
                        active ? "bg-white/10 text-white/70" : "bg-paper text-muted",
                      )}
                    >
                      {counts[item.value]}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {tickets.length === 0 ? (
          <div className="mt-5">
            <EmptyState
              icon="clipboard"
              title="Заявок пока нет"
              description="Если в аудитории сломается компьютер или оборудование, выберите его на карте, опишите проблему и приложите фото. Заявка появится здесь вместе со статусом."
              action={
                <Link href="/map" className="btn-primary">
                  <Icon name="map" size={16} />
                  Перейти к карте
                </Link>
              }
            />
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="mt-5">
            <EmptyState
              icon="filter"
              title="В этой категории заявок нет"
              description="Попробуйте выбрать другой фильтр — все обращения сохранены в истории."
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
        {tickets.length > 0 && (
          <p className="mt-4 text-[11px] text-muted">
            Показано {filteredTickets.length} из {meta.total}{" "}
            {plural(meta.total, "заявка", "заявки", "заявок")}.
          </p>
        )}
      </section>

      {user.role === "admin" && (
        <AdminExperience
          initialTicketId={null}
          embedded
          onTicketUpdated={() => router.refresh()}
          onTicketDeleted={() => router.refresh()}
        />
      )}

      <TicketDetailsModal
        open={selectedTicket !== null}
        ticket={selectedTicket}
        onClose={() => setSelectedTicketId(null)}
      />

      <Modal
        open={deleteOpen}
        onClose={() => {
          if (!deleting) setDeleteOpen(false);
        }}
        labelledBy="delete-profile-title"
        className="max-w-[480px]"
      >
        <div className="p-5 sm:p-6">
          <span className="flex size-12 items-center justify-center rounded-full border border-red/25 bg-red-soft text-red">
            <Icon name="alertTriangle" size={22} />
          </span>
          <h2
            id="delete-profile-title"
            className="mt-4 font-display text-[26px] font-bold leading-tight text-ink"
          >
            Удалить профиль?
          </h2>
          <p className="mt-2 text-[13px] leading-6 text-muted">
            Профиль и все ваши заявки будут удалены без возможности
            восстановления.
          </p>
          <ul className="mt-3 space-y-1.5 text-[12px] leading-5 text-muted">
            <li>• заявки и все прикреплённые к ним фото и видео;</li>
            <li>• история предотвращённых заявок и статистика по вам;</li>
            <li>• привязанные коды подтверждения входа.</li>
          </ul>
          {user.role === "admin" && (
            <div className="mt-4 rounded-lg border border-amber/30 bg-amber-soft px-3.5 py-3 text-[12px] leading-5 text-amber">
              Вы администратор: после удаления потеряете доступ к админ-панели.
              Если вы последний администратор, удаление будет запрещено.
            </div>
          )}
          {deleteError && (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-red/25 bg-red-soft px-3.5 py-3 text-[12px] leading-5 text-red"
            >
              {deleteError}
            </p>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteOpen(false)}
              disabled={deleting}
              className="btn-outline"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={() => void deleteProfile()}
              disabled={deleting}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-red px-4 text-[13px] font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {deleting && <Spinner size={15} />}
              Удалить навсегда
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
