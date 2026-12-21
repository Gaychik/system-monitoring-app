import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { isProfileComplete, toSessionUser } from "@/lib/domain/user";
import { requirePageUser } from "@/lib/server/page-auth";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requirePageUser();
  if (!isProfileComplete(user)) redirect("/onboarding");
  return <AppShell user={toSessionUser(user)}>{children}</AppShell>;
}
