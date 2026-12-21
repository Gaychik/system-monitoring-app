import type { SessionUser, User } from "@/lib/types";

export function isProfileComplete(user: Pick<User, "first_name" | "last_name" | "role" | "group_name">): boolean {
  const hasName = user.first_name.trim().length > 0 && user.last_name.trim().length > 0;
  if (!hasName) return false;
  if (user.role === "student") return (user.group_name ?? "").trim().length > 0;
  return true;
}

export function displayName(user: Pick<User, "first_name" | "last_name" | "username" | "role">): string {
  const full = `${user.first_name} ${user.last_name}`.trim();
  if (full) return full;
  if (user.username) return `@${user.username}`;
  return user.role === "admin" ? "Администратор" : "Пользователь";
}

export function initialsOf(firstName: string, lastName: string): string {
  const a = firstName.trim().charAt(0).toUpperCase();
  const b = lastName.trim().charAt(0).toUpperCase();
  return `${a}${b}`.trim() || "А";
}

export function toSessionUser(user: User): SessionUser {
  return {
    id: user.id,
    first_name: user.first_name,
    last_name: user.last_name,
    role: user.role,
    group_name: user.group_name,
    username: user.username,
    telegram_id: user.telegram_id,
    max_id: user.max_id,
    display_name: displayName(user),
    initials: initialsOf(user.first_name, user.last_name),
    is_profile_complete: isProfileComplete(user),
    created_at: user.created_at,
  };
}

export function roleLabel(role: User["role"]): string {
  switch (role) {
    case "student":
      return "Студент";
    case "teacher":
      return "Преподаватель";
    case "admin":
      return "Администратор";
  }
}
