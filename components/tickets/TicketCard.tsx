import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Icon } from "@/components/ui/Icon";
import { TicketPriorityBadge, TicketStatusBadge } from "@/components/tickets/TicketBadges";
import { initialsOf, roleLabel } from "@/lib/domain/user";
import type { Ticket } from "@/lib/types";
import { cn, formatDateTime, timeAgo, truncate } from "@/lib/utils";

interface TicketCardProps {
  ticket: Ticket;
  onOpen: () => void;
  footer?: ReactNode;
  className?: string;
}

export function TicketCard({ ticket, onOpen, footer, className }: TicketCardProps) {
  const author = ticket.author;
  const fullName = `${author.first_name} ${author.last_name}`.trim();
  const authorName = fullName || author.username || "Пользователь";
  const authorMeta =
    author.role === "student" && author.group_name
      ? `${roleLabel(author.role)} · ${author.group_name}`
      : roleLabel(author.role);
  const photoCount = ticket.attachments.filter((item) => item.file_type === "image").length;
  const videoCount = ticket.attachments.filter((item) => item.file_type === "video").length;

  return (
    <article
      className={cn(
        "panel group overflow-hidden p-4 transition-colors duration-200 hover:border-ink/15 sm:p-5",
        className,
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="block w-full rounded-lg text-left focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/15"
        aria-label={`Открыть заявку №${ticket.id}`}
      >
        <span className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="font-mono text-[11px] font-semibold text-muted">
              #{ticket.id}
            </span>
            <TicketStatusBadge status={ticket.status} />
            {ticket.priority === "critical" && (
              <TicketPriorityBadge priority="critical" />
            )}
          </span>
          <time
            dateTime={ticket.created_at}
            title={formatDateTime(ticket.created_at)}
            className="flex shrink-0 items-center gap-1 text-[11px] text-muted"
          >
            <Icon name="clock" size={12} />
            {timeAgo(ticket.created_at)}
          </time>
        </span>

        <span className="mt-3.5 flex items-start gap-3.5">
          <span className="flex max-w-[130px] shrink-0 items-center justify-center rounded-lg border border-line bg-paper px-2 py-1.5 text-center text-[11px] font-semibold leading-tight text-ink-soft">
            {ticket.room.title}
          </span>
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-[14px] font-bold leading-6 text-ink transition-colors group-hover:text-brand">
              {truncate(ticket.description, 170)}
            </span>
            <span className="mt-2 flex flex-wrap gap-1.5">
              {ticket.workstations.length > 0 ? (
                ticket.workstations.map((station) => (
                  <span
                    key={station.id}
                    className="rounded-lg border border-ink/[0.06] bg-cream px-2 py-1 font-mono text-[10px] font-semibold text-ink-soft/75"
                  >
                    {station.label}
                  </span>
                ))
              ) : (
                <span className="rounded-lg border border-ink/[0.06] bg-cream px-2 py-1 text-[10px] font-semibold text-ink-soft/70">
                  Вся аудитория
                </span>
              )}
            </span>
          </span>
        </span>

        <span className="mt-4 flex items-center justify-between gap-3 border-t border-ink/[0.05] pt-3">
          <span className="flex min-w-0 items-center gap-2.5">
            <Avatar
              initials={initialsOf(author.first_name, author.last_name)}
              size="sm"
              tone={author.role === "admin" ? "admin" : "brand"}
            />
            <span className="min-w-0">
              <span className="block truncate text-[12px] font-semibold text-ink-soft">
                {authorName}
              </span>
              <span className="mt-0.5 block truncate text-[10px] text-muted">
                {authorMeta}
              </span>
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2.5 text-muted">
            {ticket.ai_summary && (
              <span title="Есть резюме помощника" className="text-brand">
                <Icon name="info" size={14} />
              </span>
            )}
            {photoCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold">
                <Icon name="image" size={13} />
                {photoCount}
              </span>
            )}
            {videoCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold">
                <Icon name="video" size={13} />
                {videoCount}
              </span>
            )}
            <Icon
              name="chevronRight"
              size={16}
              className="text-muted/40 transition group-hover:translate-x-0.5 group-hover:text-brand"
            />
          </span>
        </span>
      </button>

      {footer && (
        <div className="mt-3 border-t border-ink/[0.05] pt-3">{footer}</div>
      )}
    </article>
  );
}
