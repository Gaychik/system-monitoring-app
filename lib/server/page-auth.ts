import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifySessionToken } from "@/lib/server/jwt";
import { SESSION_COOKIE } from "@/lib/server/session";
import { repository } from "@/lib/server/db";
import type { User } from "@/lib/types";

export async function getPageUser(): Promise<User | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const payload = verifySessionToken(token);
  if (!payload) return null;
  return repository.getUserById(payload.userId);
}

export async function requirePageUser(): Promise<User> {
  const user = await getPageUser();
  if (!user) redirect("/login");
  return user;
}
