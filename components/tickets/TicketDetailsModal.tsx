"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import {
  TicketPriorityBadge,
  TicketStatusBadge,
} from "@/components/tickets/TicketBadges";
import { MediaGallery } from "@/components/tickets/MediaGallery";
import { initialsOf, roleLabel } from "@/lib/domain/user";
import { TICKET_STATUS_META } from "@/lib/ticket-ui";
import type { Ticket, TicketStatus } from "@/lib/types";
import { cn, formatDateTime, timeAgo } from "@/lib/utils";

const STATUS_OPTIONS: TicketStatus[] = ["new", "in_progress", "resolved"];

interface TicketDetailsModalProps {
  open: boolean;
  ticket: Ticket | null;
  onClose: () => void;
  admin?: boolean;
  updating?: boolean;
  deleting?: boolean;
  onStatusChange?: (status: TicketStatus) => void;
  onDelete?: () => void;
}

export function TicketDetailsModal({
  open,
  ticket,
  onClose,
  admin = false,
  updating = false,
  deleting = false,
  onStatusChange,
  onDelete,
}: TicketDetailsModalProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    setConfirmDelete(false);
  }, [ticket?.id, open]);
  if (!ticket) return null;
  const author = ticket.author;
  const authorName =
    `${author.first_name} ${author.last_name}`.trim() ||
    author.username ||
    "Пользователь";
  const authorMeta =
    author.role === "student" && author.group_name
      ? `${roleLabel(author.role)} · ${author.group_name}`
      : roleLabel(author.role);

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="ticket-detail-title"
      className="max-w-[680px]"
    >
      <div className="glass sticky top-0 z-20 flex items-start justify-between gap-4 border-b border-ink/[0.06] px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <p className="eyebrow">
            <Icon name="tickets" size={13} />
            Заявка
          </p>
          <h2
            id="ticket-detail-title"
            className="mt-1 font-display text-[24px] font-bold tracking-[-0.01em] text-ink"
          >
            Заявка №{ticket.id}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="icon-button -mr-1 -mt-1 shrink-0"
          aria-label="Закрыть заявку"
        >
          <Icon name="x" size={19} />
        </button>
      </div>

      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-1.5">
          <TicketStatusBadge status={ticket.status} />
          <TicketPriorityBadge priority={ticket.priority} />
          <span className="ml-auto flex items-center gap-1 text-[11px] text-muted">
            <Icon name="clock" size={12} />
            <time dateTime={ticket.created_at} title={formatDateTime(ticket.created_at)}>
              {timeAgo(ticket.created_at)}
            </time>
          </span>
        </div>

        {admin && onStatusChange && (
          <div className="mt-5 rounded-lg border border-line bg-surface p-3.5">
            <div className="mb-2.5 flex items-center justify-between gap-3 px-0.5">
              <p className="text-[12px] font-bold text-ink">Статус заявки</p>
              {updating && (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                  <Spinner size={13} />
                  Обновляем…
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Изменить статус">
              {STATUS_OPTIONS.map((status) => {
                const meta = TICKET_STATUS_META[status];
                const active = ticket.status === status;
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => onStatusChange(status)}
                    disabled={active || updating}
                    aria-pressed={active}
                    className={cn(
                      "flex flex-col items-center justify-center gap-1.5 rounded-lg border px-2 py-3 text-[11px] font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/15 disabled:cursor-default",
                      active
                        ? "border-transparent bg-night text-white shadow-button"
                        : "border-ink/[0.07] bg-surface text-muted hover:border-ink/15 hover:bg-cream hover:text-ink",
                      updating && !active && "opacity-50",
                    )}
                  >
                    <Icon name={meta.icon} size={16} />
                    {meta.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 px-0.5 text-[11px] leading-4 text-muted">
              После смены статуса цвет аудитории и статусы ПК пересчитаются автоматически.
            </p>
          </div>
        )}

        {admin && onDelete && (
          <div className="mt-4 rounded-lg border border-line bg-surface p-3.5">
            {confirmDelete ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[12px] leading-5 text-ink-soft">
                  Удалить заявку №{ticket.id} вместе с вложениями? Действие
                  нельзя отменить.
                </p>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    disabled={deleting}
                    className="btn-outline h-9 px-3 text-[12px]"
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    onClick={onDelete}
                    disabled={deleting}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red px-3 text-[12px] font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {deleting ? <Spinner size={14} /> : <Icon name="trash" size={14} />}
                    Удалить
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-red transition hover:underline"
              >
                <Icon name="trash" size={14} />
                Удалить заявку
              </button>
            )}
          </div>
        )}

        {ticket.ai_summary && (
          <div className="mt-4 rounded-lg border border-brand/10 bg-brand-soft/60 p-4">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.13em] text-brand">
              <Icon name="info" size={14} />
              Резюме ИИ для администратора
            </p>
            <p className="mt-2 text-[13px] leading-6 text-ink-soft/80">
              {ticket.ai_summary}
            </p>
          </div>
        )}

        <section className="mt-4" aria-label="Описание проблемы">
          <h3 className="mb-2 text-[12px] font-bold text-muted">Описание проблемы</h3>
          <div className="rounded-lg border border-line bg-surface p-4">
            <p className="whitespace-pre-wrap text-[13px] leading-6 text-ink-soft">
              {ticket.description}
            </p>
          </div>
        </section>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <section className="rounded-lg border border-line bg-surface p-4" aria-label="Аудитория">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">
              Аудитория
            </h3>
            <p className="mt-1.5 font-mono text-[24px] font-semibold leading-none tracking-tight text-ink">
              {ticket.room.number}
            </p>
            <p className="mt-1.5 text-[11px] text-muted">{ticket.room.floor} этаж</p>
            <Link
              href={`/rooms/${ticket.room.id}`}
              className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-brand hover:underline"
            >
              Открыть аудиторию
              <Icon name="arrowRight" size={12} />
            </Link>
          </section>
          <section className="rounded-lg border border-line bg-surface p-4" aria-label="Компьютеры">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">
              Компьютеры
            </h3>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {ticket.workstations.length > 0 ? (
                ticket.workstations.map((station) => (
                  <Link
                    key={station.id}
                    href={`/rooms/${ticket.room.id}?workstation=${station.id}`}
                    className="rounded-lg bg-cream px-2 py-1 font-mono text-[10px] font-semibold text-ink-soft/80 transition hover:bg-brand-soft hover:text-brand"
                  >
                    {station.label}
                  </Link>
                ))
              ) : (
                <span className="text-[12px] text-muted">Вся аудитория</span>
              )}
            </div>
          </section>
        </div>

        <section className="mt-4 flex items-center gap-3 rounded-lg border border-line bg-surface p-4">
          <Avatar
            initials={initialsOf(author.first_name, author.last_name)}
            size="md"
            tone={author.role === "admin" ? "admin" : "brand"}
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold text-ink">{authorName}</p>
            <p className="mt-0.5 text-[11px] text-muted">
              {authorMeta}
              {author.username ? ` · @${author.username}` : ""}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">
              Автор
            </p>
            <p className="text-[10px] text-muted">
              {formatDateTime(ticket.created_at)}
            </p>
          </div>
        </section>

        {ticket.attachments.length > 0 && (
          <div className="mt-5">
            <MediaGallery attachments={ticket.attachments} />
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-ink/[0.06] pt-4 text-[11px] text-muted">
          <span>Создана: {formatDateTime(ticket.created_at)}</span>
          <span>Обновлена: {formatDateTime(ticket.updated_at)}</span>
          {ticket.ai_advice_shown && (
            <span className="inline-flex items-center gap-1 text-brand">
              <Icon name="info" size={12} />
              Совет ИИ был показан
            </span>
          )}
        </div>
      </div>
    </Modal>
  );
}
