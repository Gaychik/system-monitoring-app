import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  AdminPanel,
  type AdminTab,
} from "@/components/admin/AdminPanel";
import { requirePageUser } from "@/lib/server/page-auth";

export const metadata: Metadata = {
  title: "Админ-панель",
  description: "Очередь заявок академии и управление их статусами.",
};

interface AdminPageProps {
  searchParams: Promise<{ ticket?: string | string[]; tab?: string | string[] }>;
}

const TABS: AdminTab[] = [
  "tickets",
  "rooms",
  "workstations",
  "users",
  "settings",
  "stats",
];

export default async function AdminPage({ searchParams }: AdminPageProps) {
  const user = await requirePageUser();
  if (user.role !== "admin") redirect("/map");
  const query = await searchParams;
  const rawTicket = Array.isArray(query.ticket) ? query.ticket[0] : query.ticket;
  const rawTab = Array.isArray(query.tab) ? query.tab[0] : query.tab;
  const initialTab: AdminTab = TABS.includes(rawTab as AdminTab)
    ? (rawTab as AdminTab)
    : "tickets";
  const initialTicketId =
    initialTab === "tickets" && rawTicket && /^\d+$/.test(rawTicket)
      ? Number(rawTicket)
      : null;
  return (
    <AdminPanel
      initialTab={initialTab}
      initialTicketId={initialTicketId}
      currentUserId={user.id}
    />
  );
}
