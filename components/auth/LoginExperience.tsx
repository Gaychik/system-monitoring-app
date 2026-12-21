"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { Icon } from "@/components/ui/Icon";
import { ProviderMark } from "@/components/ui/ProviderMark";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { PROJECT_NAME } from "@/lib/branding";
import { ApiClientError, apiRequest } from "@/lib/client/api";
import type {
  AuthInitData,
  AuthStatusData,
  Provider,
  SessionUser,
} from "@/lib/types";

type Step = "idle" | "waiting";

const PROVIDER_LABEL: Record<Provider, string> = {
  telegram: "Telegram",
  max: "Max",
};

const HOW_IT_WORKS = [
  {
    title: "Выберите аудиторию и компьютер",
    text: "На схеме этажа отмечены кабинеты, на плане класса — каждый ПК.",
  },
  {
    title: "Опишите проблему",
    text: "При желании приложите фото или короткое видео неисправности.",
  },
  {
    title: "Следите за статусом",
    text: "Администратор получит заявку, возьмёт её в работу и закроет после ремонта.",
  },
] as const;

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function ProviderButton({
  provider,
  loading,
  disabled,
  onClick,
}: {
  provider: Provider;
  loading: boolean;
  disabled: boolean;
  onClick: (provider: Provider) => void;
}) {
  const isTelegram = provider === "telegram";
  return (
    <button
      type="button"
      onClick={() => onClick(provider)}
      disabled={disabled}
      aria-busy={loading}
      className="group flex w-full items-center gap-3 rounded-lg border border-line bg-surface p-3 text-left transition-all duration-200 hover:border-ink/25 hover:bg-cream focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/20 active:border-ink/35 disabled:cursor-wait disabled:opacity-70"
    >
      <ProviderMark provider={provider} size={40} />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold text-ink">
          Войти через {PROVIDER_LABEL[provider]}
        </span>
        <span className="mt-0.5 block text-[11px] text-muted">
          {isTelegram
            ? "Откроем бота и подтвердим вход"
            : "Альтернативный вход через Max"}
        </span>
      </span>
      {loading ? (
        <Spinner size={17} className="text-muted" />
      ) : (
        <Icon
          name="arrowRight"
          size={17}
          className="shrink-0 text-muted transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-ink"
        />
      )}
    </button>
  );
}

export function LoginExperience() {
  const router = useRouter();
  const { toast } = useToast();
  const [step, setStep] = useState<Step>("idle");
  const [provider, setProvider] = useState<Provider>("telegram");
  const [auth, setAuth] = useState<AuthInitData | null>(null);
  const [initLoading, setInitLoading] = useState<Provider | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);
  const [mockError, setMockError] = useState<string | null>(null);
  const [mockBusy, setMockBusy] = useState<"user" | "admin" | null>(null);
  const [expired, setExpired] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [finishing, setFinishing] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const finishingRef = useRef(false);

  const finishLogin = useCallback(
    (user: SessionUser) => {
      if (finishingRef.current) return;
      finishingRef.current = true;
      setFinishing(true);
      const destination = user.is_profile_complete
        ? user.role === "admin"
          ? "/admin"
          : "/map"
        : "/onboarding";
      window.setTimeout(() => {
        router.replace(destination);
        router.refresh();
      }, 550);
    },
    [router],
  );

  const startAuth = useCallback(async (nextProvider: Provider) => {
    setInitLoading(nextProvider);
    setInitError(null);
    setMockError(null);
    setPollError(null);
    setExpired(false);
    setAuth(null);
    try {
      const data = await apiRequest<AuthInitData>("/api/auth/init", {
        method: "POST",
        body: JSON.stringify({ provider: nextProvider }),
      });
      setProvider(data.provider);
      setAuth(data);
      setSecondsLeft(data.expires_in);
      setCooldownUntil(Date.now() + 30_000);
      setCooldownLeft(30);
      setResendError(null);
      setStep("waiting");
    } catch (error) {
      setInitError(
        error instanceof Error
          ? error.message
          : "Не удалось начать вход. Попробуйте ещё раз.",
      );
      setStep("idle");
    } finally {
      setInitLoading(null);
    }
  }, []);

  const pollOnce = useCallback(
    async (silent: boolean) => {
      if (!auth || finishingRef.current) return;
      try {
        const data = await apiRequest<AuthStatusData>(
          `/api/auth/status?token=${encodeURIComponent(auth.token)}`,
          { cache: "no-store" },
        );
        if (data.status === "expired") {
          setExpired(true);
          return;
        }
        if (data.status === "confirmed" && data.user) {
          setPollError(null);
          finishLogin(data.user);
        }
      } catch (error) {
        if (error instanceof ApiClientError && error.code === "TOKEN_INVALID") {
          setExpired(true);
          return;
        }
        if (!silent) {
          setPollError(
            error instanceof Error
              ? error.message
              : "Не удалось проверить подтверждение. Попробуем ещё раз.",
          );
        }
      }
    },
    [auth, finishLogin],
  );

  useEffect(() => {
    if (step !== "waiting" || !auth || expired || finishing) return;
    let cancelled = false;
    const tick = async () => {
      if (cancelled) return;
      await pollOnce(true);
    };
    void tick();
    const interval = window.setInterval(tick, 1400);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [step, auth, expired, finishing, pollOnce]);

  useEffect(() => {
    if (!auth || step !== "waiting") return;
    const update = () => {
      const left = Math.max(
        0,
        Math.ceil((new Date(auth.expires_at).getTime() - Date.now()) / 1000),
      );
      setSecondsLeft(left);
      if (left <= 0) setExpired(true);
    };
    update();
    const interval = window.setInterval(update, 1000);
    return () => window.clearInterval(interval);
  }, [auth, step]);

  useEffect(() => {
    if (step !== "waiting" || !auth) return;
    const update = () => {
      setCooldownLeft(Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000)));
    };
    update();
    const interval = window.setInterval(update, 500);
    return () => window.clearInterval(interval);
  }, [auth, cooldownUntil, step]);

  const resendCode = useCallback(async () => {
    if (!auth || resendBusy || finishingRef.current || cooldownLeft > 0) return;
    setResendBusy(true);
    setResendError(null);
    setInitError(null);
    try {
      // replace_token инвалидирует старый код на сервере и сбрасывает таймер 5 минут.
      const data = await apiRequest<AuthInitData>("/api/auth/init", {
        method: "POST",
        body: JSON.stringify({
          provider: auth.provider,
          replace_token: auth.token,
        }),
      });
      setProvider(data.provider);
      setAuth(data);
      setSecondsLeft(data.expires_in);
      setExpired(false);
      setPollError(null);
      setMockError(null);
      setCooldownUntil(Date.now() + 30_000);
      setCooldownLeft(30);
      toast({
        title: "Код отправлен повторно",
        description: "Старый код больше не действует.",
        tone: "success",
      });
    } catch (error) {
      setResendError(
        error instanceof Error
          ? error.message
          : "Не удалось отправить код повторно. Попробуйте ещё раз.",
      );
    } finally {
      setResendBusy(false);
    }
  }, [auth, cooldownLeft, resendBusy, toast]);

  const resetToIdle = () => {
    if (finishingRef.current) return;
    setStep("idle");
    setAuth(null);
    setExpired(false);
    setInitError(null);
    setPollError(null);
    setMockError(null);
    setResendError(null);
    setCooldownUntil(0);
    setCooldownLeft(0);
  };

  const copyCode = async () => {
    if (!auth) return;
    try {
      await navigator.clipboard.writeText(auth.code);
      toast({ title: "Код скопирован", tone: "success" });
    } catch {
      toast({
        title: "Не удалось скопировать",
        description: "Выделите код и скопируйте его вручную.",
        tone: "error",
      });
    }
  };

  const confirmMock = async (asAdmin: boolean) => {
    if (!auth || mockBusy) return;
    setMockBusy(asAdmin ? "admin" : "user");
    setMockError(null);
    setPollError(null);
    try {
      await apiRequest("/api/dev/auth/confirm", {
        method: "POST",
        body: JSON.stringify({ token: auth.token, as_admin: asAdmin }),
      });
      await pollOnce(false);
    } catch (error) {
      setMockError(
        error instanceof Error
          ? error.message
          : "Локальное подтверждение не сработало.",
      );
    } finally {
      setMockBusy(null);
    }
  };

  const formattedCode = auth ? `${auth.code.slice(0, 3)} ${auth.code.slice(3)}` : "";

  return (
    <main id="main-content" className="min-h-dvh bg-paper">
      <div className="mx-auto grid min-h-dvh max-w-[1400px] lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <section className="flex flex-col border-b border-line px-6 pb-8 pt-6 sm:px-10 lg:min-h-dvh lg:border-b-0 lg:border-r lg:px-14 lg:pb-9 lg:pt-9 xl:px-20">
          <Logo />

          <div className="my-auto max-w-[620px] py-10 lg:py-14">
            <p className="eyebrow">
              <Icon name="shield" size={14} />
              {PROJECT_NAME}
            </p>
            <h1 className="mt-4 max-w-[570px] font-display text-[36px] font-bold leading-[1.08] tracking-[-0.02em] text-ink sm:text-[46px] xl:text-[54px]">
              Заявки о неисправностях учебной техники
            </h1>
            <p className="mt-5 max-w-[520px] text-[14px] leading-7 text-muted">
              Отметьте компьютер на схеме аудитории, опишите проблему и
              приложите фото. Администратор получит заявку в панели, а карта
              корпуса покажет её статус.
            </p>

            <ol className="mt-9 hidden border-t border-line sm:block">
              {HOW_IT_WORKS.map((item, index) => (
                <li
                  key={item.title}
                  className="flex items-baseline gap-4 border-b border-line py-3.5"
                >
                  <span className="font-mono text-[11px] text-muted">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div>
                    <p className="text-[13px] font-semibold text-ink">{item.title}</p>
                    <p className="mt-0.5 text-[12px] leading-5 text-muted">{item.text}</p>
                  </div>
                </li>
              ))}
            </ol>

            <p className="mt-6 hidden items-center gap-4 text-[11px] text-muted sm:flex">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-sm bg-green" />
                Всё исправно
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-sm bg-amber" />
                Есть заявка
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-sm bg-red" />
                Нужна помощь
              </span>
            </p>
          </div>

          <p className="hidden text-[11px] text-muted lg:block">
            {PROJECT_NAME} · сервис неисправностей академии
          </p>
        </section>

        <section className="flex items-start justify-center px-4 py-8 sm:px-8 lg:items-center lg:px-12 lg:py-12">
          <div className="w-full max-w-[420px]">
            <div className="mb-6 flex items-center justify-end">
              <ThemeToggle />
            </div>

            {finishing ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <span className="flex size-14 items-center justify-center rounded-full border border-green/25 bg-green-soft text-green">
                  <Icon name="check" size={26} strokeWidth={2.4} />
                </span>
                <h2 className="mt-6 font-display text-[26px] font-bold tracking-[-0.01em] text-ink">
                  Вход подтверждён
                </h2>
                <p className="mt-2 text-sm text-muted">Открываем карту аудиторий…</p>
              </div>
            ) : step === "idle" ? (
              <div className="animate-fade-in">
                <p className="eyebrow">
                  <Icon name="lock" size={13} />
                  Вход в сервис
                </p>
                <h2 className="mt-3 font-display text-[32px] font-bold leading-[1.08] tracking-[-0.02em] text-ink sm:text-[38px]">
                  Начните работу
                </h2>
                <p className="mt-3 max-w-[380px] text-[14px] leading-6 text-muted">
                  Войдите через удобный мессенджер. Пароль не нужен — бот
                  подтвердит, что вы свой.
                </p>

                <div className="mt-7 flex flex-col gap-2.5">
                  <ProviderButton
                    provider="telegram"
                    loading={initLoading === "telegram"}
                    disabled={initLoading !== null}
                    onClick={(next) => void startAuth(next)}
                  />
                  <ProviderButton
                    provider="max"
                    loading={initLoading === "max"}
                    disabled={initLoading !== null}
                    onClick={(next) => void startAuth(next)}
                  />
                </div>

                {initError && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2.5 rounded-lg border border-red/25 bg-red-soft px-3.5 py-3 text-[12px] leading-5 text-red"
                  >
                    <Icon name="alertCircle" size={16} className="mt-0.5 shrink-0" />
                    <span>{initError}</span>
                  </div>
                )}

                <div className="mt-7 border-t border-line pt-4">
                  <p className="text-[12px] font-semibold text-ink">Первый раз здесь?</p>
                  <p className="mt-1 text-[12px] leading-5 text-muted">
                    Аккаунт создастся автоматически. Останется указать имя,
                    фамилию, роль и группу.
                  </p>
                </div>

                <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-muted">
                  <Icon name="lock" size={12} />
                  Вход защищён одноразовым кодом, срок действия — 5 минут
                </p>
              </div>
            ) : (
              <div className="animate-fade-in">
                <button
                  type="button"
                  onClick={resetToIdle}
                  className="btn-ghost -ml-2 h-9 px-2 text-[12px]"
                >
                  <Icon name="arrowLeft" size={15} />
                  Назад
                </button>

                <div className="mt-3 flex items-center gap-2.5">
                  <ProviderMark provider={provider} size={36} />
                  <div>
                    <p className="eyebrow">Подтверждение входа</p>
                    <p className="text-[13px] font-semibold text-ink-soft">
                      {PROVIDER_LABEL[provider]}
                    </p>
                  </div>
                </div>

                {expired ? (
                  <div className="py-10 text-center">
                    <span className="mx-auto flex size-14 items-center justify-center rounded-full border border-amber/25 bg-amber-soft text-amber">
                      <Icon name="clock" size={26} />
                    </span>
                    <h2 className="mt-5 font-display text-[26px] font-bold tracking-[-0.01em] text-ink">
                      Код истёк
                    </h2>
                    <p className="mx-auto mt-2 max-w-[300px] text-[13px] leading-5 text-muted">
                      Одноразовый код действует 5 минут. Получите новый — это
                      займёт секунду.
                    </p>
                    <button
                      type="button"
                      onClick={() => void startAuth(provider)}
                      disabled={initLoading !== null}
                      className="btn-primary mt-6 w-full"
                    >
                      {initLoading ? <Spinner size={17} /> : <Icon name="refresh" size={17} />}
                      Получить новый код
                    </button>
                    {initError && (
                      <p role="alert" className="mt-3 text-[12px] text-red">
                        {initError}
                      </p>
                    )}
                  </div>
                ) : (
                  <>
                    <h2 className="mt-5 font-display text-[28px] font-bold leading-tight tracking-[-0.015em] text-ink sm:text-[32px]">
                      Остался один шаг
                    </h2>
                    <p className="mt-2 text-[13px] leading-5 text-muted">
                      {auth?.deep_link
                        ? `Откройте бота в ${PROVIDER_LABEL[provider]} и отправьте ему код ниже.`
                        : `Откройте бота в ${PROVIDER_LABEL[provider]} и отправьте ему код ниже. Ссылка на бота пока не настроена — используйте код.`}
                    </p>

                    <div className="mt-5 rounded-lg border border-line bg-cream p-4 text-center sm:p-5">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                        Одноразовый код
                      </p>
                      <div
                        className="mt-2.5 whitespace-nowrap font-mono text-[36px] font-semibold leading-none tracking-[0.08em] text-ink sm:text-[40px]"
                        aria-label={`Код ${auth ? auth.code.split("").join(" ") : ""}`}
                      >
                        {formattedCode}
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyCode()}
                        className="btn-ghost mx-auto mt-2 h-8 px-3 text-[12px]"
                      >
                        <Icon name="copy" size={14} />
                        Скопировать код
                      </button>
                      <div className="mt-3 h-1 overflow-hidden rounded-full bg-ink/[0.08]">
                        <div
                          className="h-full rounded-full bg-brand transition-[width] duration-1000 ease-linear"
                          style={{ width: `${Math.max(0, Math.min(100, (secondsLeft / 300) * 100))}%` }}
                        />
                      </div>
                      <p className="mt-2 text-[11px] tabular-nums text-muted">
                        Действует ещё{" "}
                        <span className="font-semibold text-ink-soft">
                          {formatCountdown(secondsLeft)}
                        </span>
                      </p>
                    </div>

                    {auth?.deep_link && (
                      <a
                        href={auth.deep_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-brand mt-4 w-full"
                      >
                        <ProviderMark provider={provider} size={18} />
                        Открыть {PROVIDER_LABEL[provider]}
                        <Icon name="externalLink" size={15} className="ml-auto opacity-60" />
                      </a>
                    )}

                    <div className="mt-4 flex items-center justify-center gap-2 text-[12px] text-muted">
                      <span className="flex gap-1">
                        {[0, 1, 2].map((index) => (
                          <span
                            key={index}
                            className="size-1.5 animate-pulse-dot rounded-full bg-brand"
                            style={{ animationDelay: `${index * 0.18}s` }}
                          />
                        ))}
                      </span>
                      Ждём подтверждение…
                    </div>

                    {pollError && (
                      <p role="alert" className="mt-3 text-center text-[12px] text-red">
                        {pollError}
                      </p>
                    )}

                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={() => void resendCode()}
                        disabled={resendBusy || cooldownLeft > 0}
                        className="btn-outline w-full"
                        aria-busy={resendBusy}
                      >
                        {resendBusy ? (
                          <Spinner size={16} />
                        ) : cooldownLeft > 0 ? (
                          <Icon name="clock" size={16} />
                        ) : (
                          <Icon name="refresh" size={16} />
                        )}
                        {resendBusy
                          ? "Отправляем новый код…"
                          : cooldownLeft > 0
                            ? `Отправить код повторно через ${formatCountdown(cooldownLeft)}`
                            : "Отправить код повторно"}
                      </button>
                      {resendError && (
                        <p
                          role="alert"
                          className="mt-2.5 rounded-lg border border-red/25 bg-red-soft px-3 py-2 text-[12px] leading-5 text-red"
                        >
                          {resendError}
                        </p>
                      )}
                    </div>

                    {auth?.mock_auth_enabled && (
                      <div className="mt-5 rounded-lg border border-dashed border-line bg-cream/70 p-4">
                        <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                          <Icon name="info" size={13} />
                          Локальный режим
                        </p>
                        <p className="mt-1.5 text-[12px] leading-5 text-ink-soft/75">
                          Бот на этом стенде не подключён. Подтвердите вход
                          вручную — бэкенд выполнит тот же сценарий, что и бот.
                        </p>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => void confirmMock(false)}
                            disabled={mockBusy !== null}
                            className="btn-outline h-10 min-h-0 px-3 py-2 text-[12px]"
                          >
                            {mockBusy === "user" ? <Spinner size={15} /> : <Icon name="user" size={15} />}
                            Как пользователь
                          </button>
                          <button
                            type="button"
                            onClick={() => void confirmMock(true)}
                            disabled={mockBusy !== null}
                            className="btn-outline h-10 min-h-0 px-3 py-2 text-[12px]"
                          >
                            {mockBusy === "admin" ? <Spinner size={15} /> : <Icon name="admin" size={15} />}
                            Как админ
                          </button>
                        </div>
                        {mockError && (
                          <p role="alert" className="mt-2.5 text-[12px] leading-4 text-red">
                            {mockError}
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
