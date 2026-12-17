import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OnboardingForm } from "@/components/auth/OnboardingForm";
import { isProfileComplete, toSessionUser } from "@/lib/domain/user";
import { requirePageUser } from "@/lib/server/page-auth";

export const metadata: Metadata = {
  title: "Заполнение профиля",
  description: "Укажите имя, фамилию, роль и группу, чтобы завершить вход.",
};

export default async function OnboardingPage() {
  const user = await requirePageUser();
  if (isProfileComplete(user)) {
    redirect(user.role === "admin" ? "/admin" : "/map");
  }
  return <OnboardingForm initialUser={toSessionUser(user)} />;
}
