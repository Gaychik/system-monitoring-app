import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginExperience } from "@/components/auth/LoginExperience";
import { isProfileComplete } from "@/lib/domain/user";
import { getPageUser } from "@/lib/server/page-auth";

export const metadata: Metadata = {
  title: "Вход",
  description: "Войдите в сервис неисправностей академии через Telegram или Max.",
};

export default async function LoginPage() {
  const user = await getPageUser();
  if (user) {
    if (!isProfileComplete(user)) redirect("/onboarding");
    redirect(user.role === "admin" ? "/admin" : "/map");
  }
  return <LoginExperience />;
}
