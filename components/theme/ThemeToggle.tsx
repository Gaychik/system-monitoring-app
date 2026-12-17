"use client";

import { Icon } from "@/components/ui/Icon";
import { useTheme } from "@/components/theme/ThemeProvider";
import { cn } from "@/lib/utils";

interface ThemeToggleProps {
  className?: string;
}

export function ThemeToggle({ className }: ThemeToggleProps) {
  const { theme, setTheme } = useTheme();
  return (
    <div
      role="group"
      aria-label="Тема оформления"
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-line bg-surface/75 p-1 shadow-sm backdrop-blur",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setTheme("light")}
        aria-label="Светлая тема"
        aria-pressed={theme === null ? undefined : theme === "light"}
        title="Светлая тема"
        className="theme-choice theme-choice-light inline-flex size-7 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
      >
        <Icon name="sun" size={14} />
      </button>
      <button
        type="button"
        onClick={() => setTheme("dark")}
        aria-label="Тёмная тема"
        aria-pressed={theme === null ? undefined : theme === "dark"}
        title="Тёмная тема"
        className="theme-choice theme-choice-dark inline-flex size-7 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
      >
        <Icon name="moon" size={13} />
      </button>
    </div>
  );
}
