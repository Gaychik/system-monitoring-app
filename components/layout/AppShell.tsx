"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { Avatar } from "@/components/ui/Avatar";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { roleLabel } from "@/lib/domain/user";
import type { SessionUser } from "@/lib/types";
import { cn } from "@/lib/utils";

interface AppShellProps {
  user: SessionUser;
  children: ReactNode;
}

interface NavItem {
  href: string;
  label: string;
  shortLabel?: string;
  icon: IconName;
  active: (pathname: string) => boolean;
}

export function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname() ?? "";
  const isRoomPage = pathname.startsWith("/rooms/");

  const items: NavItem[] = [
    {
      href: "/map",
      label: "Карта",
      icon: "map",
      active: (path) => path === "/map" || path.startsWith("/rooms/"),
    },
    {
      href: "/tickets",
      label: "Мои заявки",
      shortLabel: "Заявки",
      icon: "tickets",
      active: (path) => path.startsWith("/tickets"),
    },
  ];
  if (user.role === "admin") {
    items.push({
      href: "/admin",
      label: "Админ-панель",
      shortLabel: "Админ",
      icon: "admin",
      active: (path) => path.startsWith("/admin"),
    });
  }
  items.push({
    href: "/profile",
    label: "Профиль",
    icon: "user",
    active: (path) => path.startsWith("/profile"),
  });

  const userMeta =
    user.role === "student" && user.group_name
      ? `${roleLabel(user.role)} · ${user.group_name}`
      : roleLabel(user.role);

  return (
    <div className="relative flex min-h-dvh flex-col bg-paper">
      <header className="glass sticky top-0 z-40 border-b border-line">
        <div className="container-app flex h-16 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-8">
            <Logo hideSubtitleOnMobile />
            <nav aria-label="Основная навигация" className="hidden items-center gap-1 md:flex">
              {items.map((item) => {
                const active = item.active(pathname);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative inline-flex h-16 items-center gap-2 px-3 text-[13px] font-semibold transition-colors duration-200",
                      active
                        ? "text-ink after:absolute after:inset-x-3 after:bottom-0 after:h-[2px] after:bg-ink"
                        : "text-muted hover:text-ink",
                    )}
                  >
                    <Icon name={item.icon} size={15} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <ThemeToggle />
            <Link
              href="/profile"
              aria-label="Открыть профиль"
              title="Открыть профиль"
              className="hidden items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-cream sm:flex"
            >
              <Avatar
                initials={user.initials}
                size="md"
                tone={user.role === "admin" ? "admin" : "brand"}
              />
              <div className="hidden max-w-[160px] leading-tight xl:block">
                <p className="truncate text-[12px] font-bold text-ink">{user.display_name}</p>
                <p className="mt-0.5 truncate text-[10px] font-medium text-muted">{userMeta}</p>
              </div>
            </Link>
            <Link
              href="/profile"
              aria-label="Открыть профиль"
              className="rounded-lg p-0.5 transition-colors hover:bg-cream sm:hidden"
            >
              <Avatar
                initials={user.initials}
                size="sm"
                tone={user.role === "admin" ? "admin" : "brand"}
              />
            </Link>
            <LogoutButton iconOnly />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className={cn("flex-1", !isRoomPage && "pb-24 md:pb-0")}
      >
        {children}
      </main>

      {!isRoomPage && (
        <nav
          aria-label="Мобильная навигация"
          className="safe-bottom glass fixed inset-x-0 bottom-0 z-40 border-t border-line md:hidden"
        >
          <div
            className={cn(
              "mx-auto grid max-w-md px-4 pt-1.5",
              items.length === 4
                ? "grid-cols-4"
                : items.length === 3
                  ? "grid-cols-3"
                  : "grid-cols-2",
            )}
          >
            {items.map((item) => {
              const active = item.active(pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-lg py-1.5 text-[10px] font-semibold transition-colors",
                    active ? "text-ink" : "text-muted",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-7 w-12 items-center justify-center rounded-md transition-colors",
                      active && "bg-cream",
                    )}
                  >
                    <Icon name={item.icon} size={18} />
                  </span>
                  {item.shortLabel ?? item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
