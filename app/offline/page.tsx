import type { Metadata } from "next";
import { Logo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Icon } from "@/components/ui/Icon";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Нет подключения",
  description: "Страница недоступна без интернета.",
};

export default function OfflinePage() {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-paper px-5 py-10">
      <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>
      <div className="relative w-full max-w-[520px] animate-fade-up">
        <div className="mb-7 flex justify-center">
          <Logo href={null} />
        </div>
        <div className="panel overflow-hidden p-7 text-center sm:p-10">
          <span className="mx-auto flex size-16 items-center justify-center rounded-lg bg-amber-soft text-amber">
            <Icon name="wifi" size={28} />
          </span>
          <p className="eyebrow mt-6 justify-center">
            <Icon name="info" size={14} />
            Офлайн-режим
          </p>
          <h1 className="mt-2.5 font-display text-[30px] font-bold leading-[1.08] tracking-[-0.015em] text-ink">
            Интернет пропал
          </h1>
          <p className="mx-auto mt-3 max-w-[360px] text-[13px] leading-6 text-muted">
            Карта и заявки загружаются с сервера, поэтому без подключения мы не
            можем показать актуальные данные. Проверьте сеть — и попробуйте снова.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <a href="/" className="btn-primary">
              <Icon name="refresh" size={16} />
              Попробовать снова
            </a>
          </div>
          <p className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-muted">
            <Icon name="lock" size={12} />
            Заявки и фото не сохраняются в кэше браузера
          </p>
        </div>
      </div>
    </main>
  );
}
