import { redirect } from "next/navigation";
import { isProfileComplete } from "@/lib/domain/user";
import { getPageUser } from "@/lib/server/page-auth";

export default async function HomePage() {
  const user = await getPageUser();
  if (!user) redirect("/login");
  if (!isProfileComplete(user)) redirect("/onboarding");
  redirect(user.role === "admin" ? "/admin" : "/map");
}
