"use client";

import { useState } from "react";
import { AdminExperience } from "@/components/admin/AdminExperience";
import { RoomsManager } from "@/components/admin/RoomsManager";
import { SettingsManager } from "@/components/admin/SettingsManager";
import { StatsDashboard } from "@/components/admin/StatsDashboard";
import { UsersManager } from "@/components/admin/UsersManager";
import { WorkstationsManager } from "@/components/admin/WorkstationsManager";
import { Icon, type IconName } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";

export type AdminTab =
  | "tickets"
  | "rooms"
  | "workstations"
  | "users"
  | "settings"
  | "stats";

export const ADMIN_TABS: Array<{
  value: AdminTab;
  label: string;
  icon: IconName;
}> = [
  { value: "tickets", label: "Заявки", icon: "tickets" },
  { value: "rooms", label: "Аудитории", icon: "map" },
  { value: "workstations", label: "Компьютеры", icon: "monitor" },
  { value: "users", label: "Пользователи", icon: "users" },
  { value: "settings", label: "Настройки", icon: "settings" },
  { value: "stats", label: "Статистика", icon: "chart" },
];

interface AdminPanelProps {
  initialTab: AdminTab;
  initialTicketId: number | null;
  currentUserId: number;
}

export function AdminPanel({
  initialTab,
  initialTicketId,
  currentUserId,
}: AdminPanelProps) {
  const [tab, setTab] = useState<AdminTab>(initialTab);

  const selectTab = (next: AdminTab) => {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "tickets") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    if (next !== "tickets") url.searchParams.delete("ticket");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  };

  return (
    <div className="container-app pb-16 pt-8 sm:pt-10">
      <div className="max-w-[760px]">
        <p className="eyebrow">
          <Icon name="admin" size={14} />
          Администрирование
        </p>
        <h1 className="mt-2.5 font-display text-[34px] font-bold leading-[1.05] tracking-[-0.02em] text-ink sm:text-[44px]">
          Панель управления
        </h1>
        <p className="mt-3 max-w-[620px] text-[14px] leading-6 text-muted">
          Заявки, аудитории, компьютеры, пользователи, настройки и статистика
          сервиса в одном месте.
        </p>
      </div>

      <nav
        aria-label="Разделы админ-панели"
        className="mt-6 flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg border border-line bg-surface p-1"
      >
        {ADMIN_TABS.map((item) => {
          const active = tab === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => selectTab(item.value)}
              aria-pressed={active}
              className={cn(
                "inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-[12px] font-semibold transition",
                active
                  ? "bg-night text-white"
                  : "text-muted hover:bg-cream hover:text-ink",
              )}
            >
              <Icon name={item.icon} size={15} />
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="mt-6">
        {tab === "tickets" && (
          <AdminExperience
            initialTicketId={initialTicketId}
            embedded
            flush
            hideIntro
          />
        )}
        {tab === "rooms" && <RoomsManager />}
        {tab === "workstations" && <WorkstationsManager />}
        {tab === "users" && <UsersManager currentUserId={currentUserId} />}
        {tab === "settings" && <SettingsManager />}
        {tab === "stats" && <StatsDashboard />}
      </div>
    </div>
  );
}
