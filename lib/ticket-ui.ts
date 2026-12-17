import type { IconName } from "@/components/ui/Icon";
import type { TicketPriority, TicketStatus } from "@/lib/types";

export const TICKET_STATUS_META: Record<
  TicketStatus,
  { label: string; icon: IconName; badgeClass: string; dotClass: string }
> = {
  new: {
    label: "Новая",
    icon: "message",
    badgeClass: "bg-brand-soft text-brand",
    dotClass: "bg-brand",
  },
  in_progress: {
    label: "В работе",
    icon: "bolt",
    badgeClass: "bg-amber-soft text-amber",
    dotClass: "bg-amber",
  },
  resolved: {
    label: "Решена",
    icon: "checkCircle",
    badgeClass: "bg-green-soft text-green",
    dotClass: "bg-green",
  },
};

export const PRIORITY_META: Record<
  TicketPriority,
  { label: string; badgeClass: string; icon: IconName }
> = {
  normal: {
    label: "Обычная",
    badgeClass: "bg-ink/[0.05] text-muted",
    icon: "clock",
  },
  critical: {
    label: "Критично",
    badgeClass: "bg-red-soft text-red",
    icon: "alertTriangle",
  },
};
