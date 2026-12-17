import { Icon } from "@/components/ui/Icon";
import { PRIORITY_META, TICKET_STATUS_META } from "@/lib/ticket-ui";
import type { TicketPriority, TicketStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export function TicketStatusBadge({
  status,
  className,
}: {
  status: TicketStatus;
  className?: string;
}) {
  const meta = TICKET_STATUS_META[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold",
        meta.badgeClass,
        className,
      )}
    >
      <Icon name={meta.icon} size={12} />
      {meta.label}
    </span>
  );
}

export function TicketPriorityBadge({
  priority,
  className,
}: {
  priority: TicketPriority;
  className?: string;
}) {
  const meta = PRIORITY_META[priority];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold",
        meta.badgeClass,
        className,
      )}
    >
      <Icon name={meta.icon} size={11} />
      {meta.label}
    </span>
  );
}
