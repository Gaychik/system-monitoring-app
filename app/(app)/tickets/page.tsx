import type { Metadata } from "next";
import { TicketsExperience } from "@/components/tickets/TicketsExperience";

export const metadata: Metadata = {
  title: "Мои заявки",
  description: "История ваших обращений и статусы их выполнения.",
};

export default function TicketsPage() {
  return <TicketsExperience />;
}
