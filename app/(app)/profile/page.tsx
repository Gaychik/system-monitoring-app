import type { Metadata } from "next";
import { ProfileExperience } from "@/components/profile/ProfileExperience";
import { toSessionUser } from "@/lib/domain/user";
import { repository } from "@/lib/server/db";
import { requirePageUser } from "@/lib/server/page-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Профиль",
  description: "Данные учётной записи, привязанные мессенджеры и история заявок.",
};

export default async function ProfilePage() {
  const user = await requirePageUser();
  const data = await repository.listTickets({ author_id: user.id });
  return (
    <ProfileExperience
      user={toSessionUser(user)}
      tickets={data.tickets}
      meta={data.meta}
    />
  );
}
