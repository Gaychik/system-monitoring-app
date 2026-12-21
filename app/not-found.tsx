import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Icon } from "@/components/ui/Icon";

export default function NotFound() {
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
          <p className="font-mono text-[64px] font-semibold leading-none tracking-[-0.06em] text-ink/10">
            404
          </p>
          <h1 className="-mt-5 font-display text-[30px] font-bold tracking-[-0.015em] text-ink">
            Такой страницы нет
          </h1>
          <p className="mx-auto mt-3 max-w-[380px] text-[13px] leading-6 text-muted">
            Возможно, ссылка устарела или в адресе опечатка. Вернитесь к карте
            аудиторий — там всё самое нужное.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <Link href="/map" className="btn-primary">
              <Icon name="map" size={16} />
              К карте аудиторий
            </Link>
            <Link href="/" className="btn-outline">
              На главную
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
