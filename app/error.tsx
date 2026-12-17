"use client";

import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Icon } from "@/components/ui/Icon";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-paper px-5 py-10">
      <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>
      <div className="relative w-full max-w-[560px] animate-fade-up">
        <div className="mb-7 flex justify-center">
          <Logo />
        </div>
        <div className="panel overflow-hidden p-7 text-center sm:p-10">
          <span className="mx-auto flex size-16 items-center justify-center rounded-lg bg-red-soft text-red">
            <Icon name="alertTriangle" size={28} />
          </span>
          <h1 className="mt-5 font-display text-[30px] font-bold tracking-[-0.015em] text-ink">
            Что-то пошло не так
          </h1>
          <p className="mx-auto mt-3 max-w-[380px] text-[13px] leading-6 text-muted">
            Мы уже записали ошибку в журнал. Попробуйте обновить страницу — обычно
            этого достаточно. Если нет, вернитесь на карту.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <button type="button" onClick={reset} className="btn-primary">
              <Icon name="refresh" size={16} />
              Попробовать снова
            </button>
            <Link href="/map" className="btn-outline">
              К карте
            </Link>
          </div>
          {error.digest && (
            <p className="mt-4 font-mono text-[10px] text-muted/60">
              Код ошибки: {error.digest}
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
