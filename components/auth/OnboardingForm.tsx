"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { Icon } from "@/components/ui/Icon";
import { Spinner } from "@/components/ui/Spinner";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { apiRequest } from "@/lib/client/api";
import type { SessionUser, UserRole } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { PROJECT_NAME } from "@/lib/branding";

interface OnboardingFormProps {
  initialUser: SessionUser;
}

type SelectableRole = Extract<UserRole, "student" | "teacher">;

export function OnboardingForm({ initialUser }: OnboardingFormProps) {
  const router = useRouter();
  const [firstName, setFirstName] = useState(initialUser.first_name);
  const [lastName, setLastName] = useState(initialUser.last_name);
  const [role, setRole] = useState<SelectableRole>(
    initialUser.role === "teacher" ? "teacher" : "student",
  );
  const [groupName, setGroupName] = useState(initialUser.group_name ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    firstName?: string;
    lastName?: string;
    groupName?: string;
  }>({});

  const greetingName = firstName.trim() || initialUser.first_name || "коллега";

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    const nextErrors: typeof fieldErrors = {};
    if (!firstName.trim()) nextErrors.firstName = "Укажите имя.";
    if (!lastName.trim()) nextErrors.lastName = "Укажите фамилию.";
    if (role === "student" && !groupName.trim()) nextErrors.groupName = "Укажите группу.";
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await apiRequest<SessionUser>("/api/users/me", {
        method: "PATCH",
        body: JSON.stringify({
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          role,
          group_name: role === "student" ? groupName.trim() : null,
        }),
      });
      router.replace("/map");
      router.refresh();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Не удалось сохранить профиль. Попробуйте ещё раз.",
      );
      setSubmitting(false);
    }
  };

  return (
    <main id="main-content" className="relative min-h-dvh overflow-hidden bg-paper">
      <div className="container-app relative flex min-h-dvh flex-col py-5 sm:py-7">
        <header className="flex items-center justify-between">
          <Logo />
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <LogoutButton iconOnly />
          </div>
        </header>

        <div className="flex flex-1 items-center justify-center py-7 sm:py-10">
          <div className="grid w-full max-w-[1040px] animate-fade-up overflow-hidden rounded-xl border border-line bg-surface shadow-card lg:grid-cols-[0.78fr_1.22fr]">
            <aside className="relative hidden overflow-hidden bg-night p-9 text-white lg:flex lg:flex-col lg:justify-between">
              <div className="relative">
                <span className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-white/[.06] px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/65">
                  <Icon name="user" size={13} />
                  Шаг 2 из 2
                </span>
                <h2 className="mt-6 font-display text-[36px] font-bold leading-[1.08] tracking-[-0.02em] xl:text-[42px]">
                  Ещё пара деталей — и можно работать.
                </h2>
                <p className="mt-5 max-w-[290px] text-[13px] leading-6 text-white/55">
                  Профиль нужен, чтобы администратор понимал, кому ответить по
                  заявке, и видел группу или роль отправителя.
                </p>
              </div>

              <div className="relative mt-10 space-y-2.5">
                {[
                  { label: "Вход подтверждён", state: "done" },
                  { label: "Профиль", state: "active" },
                  { label: "Карта и заявки", state: "next" },
                ].map((item, index) => (
                  <div
                    key={item.label}
                    className={cn(
                      "flex items-center gap-3 rounded-lg border px-3.5 py-3 text-[12px] font-semibold",
                      item.state === "active"
                        ? "border-white/15 bg-white/[0.08] text-white"
                        : "border-transparent text-white/35",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-6 items-center justify-center rounded-full text-[10px] font-bold",
                        item.state === "done" && "bg-emerald-400/15 text-emerald-300",
                        item.state === "active" && "bg-white text-night",
                        item.state === "next" && "border border-white/10 text-white/35",
                      )}
                    >
                      {item.state === "done" ? <Icon name="check" size={12} /> : `0${index + 1}`}
                    </span>
                    {item.label}
                  </div>
                ))}
              </div>

              <p className="relative mt-8 flex items-start gap-2 text-[11px] leading-4 text-white/35">
                <Icon name="lock" size={13} className="mt-0.5 shrink-0" />
                Данные профиля видит только администратор сервиса.
              </p>
            </aside>

            <section className="p-6 sm:p-9 lg:p-11">
              <p className="eyebrow lg:hidden">
                <Icon name="user" size={14} />
                Шаг 2 из 2
              </p>
              <div className="mt-3 flex items-start justify-between gap-4">
                <div>
                  <h1 className="font-display text-[30px] font-bold leading-[1.1] tracking-[-0.015em] text-ink sm:text-[36px]">
                    Добро пожаловать, {greetingName}
                  </h1>
                  <p className="mt-2 max-w-[440px] text-[14px] leading-6 text-muted">
                    Заполните короткую анкету — после этого откроется карта
                    аудиторий и подача заявок.
                  </p>
                </div>
                <span className="hidden size-12 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand sm:flex">
                  <Icon name="user" size={24} />
                </span>
              </div>

              <form onSubmit={(event) => void handleSubmit(event)} className="mt-7" noValidate>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="first_name" className="field-label">
                      Имя
                    </label>
                    <input
                      id="first_name"
                      name="first_name"
                      value={firstName}
                      onChange={(event) => {
                        setFirstName(event.target.value);
                        if (fieldErrors.firstName) {
                          setFieldErrors((current) => ({ ...current, firstName: undefined }));
                        }
                      }}
                      autoComplete="given-name"
                      maxLength={80}
                      placeholder="Иван"
                      className="field-input"
                      aria-invalid={Boolean(fieldErrors.firstName)}
                    />
                    {fieldErrors.firstName && (
                      <p className="mt-1.5 text-[12px] text-red">{fieldErrors.firstName}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="last_name" className="field-label">
                      Фамилия
                    </label>
                    <input
                      id="last_name"
                      name="last_name"
                      value={lastName}
                      onChange={(event) => {
                        setLastName(event.target.value);
                        if (fieldErrors.lastName) {
                          setFieldErrors((current) => ({ ...current, lastName: undefined }));
                        }
                      }}
                      autoComplete="family-name"
                      maxLength={80}
                      placeholder="Петров"
                      className="field-input"
                      aria-invalid={Boolean(fieldErrors.lastName)}
                    />
                    {fieldErrors.lastName && (
                      <p className="mt-1.5 text-[12px] text-red">{fieldErrors.lastName}</p>
                    )}
                  </div>
                </div>

                <fieldset className="mt-5">
                  <legend className="field-label">Ваша роль</legend>
                  <div
                    role="radiogroup"
                    aria-label="Роль в сервисе"
                    className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                  >
                    {(
                      [
                        {
                          value: "student",
                          title: "Студент",
                          subtitle: "Учусь в академии",
                          icon: "user" as const,
                        },
                        {
                          value: "teacher",
                          title: "Преподаватель",
                          subtitle: "Провожу занятия",
                          icon: "users" as const,
                        },
                      ] satisfies Array<{
                        value: SelectableRole;
                        title: string;
                        subtitle: string;
                        icon: "user" | "users";
                      }>
                    ).map((option) => {
                      const active = role === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            setRole(option.value);
                            if (fieldErrors.groupName && option.value === "teacher") {
                              setFieldErrors((current) => ({ ...current, groupName: undefined }));
                            }
                          }}
                          className={cn(
                            "group relative flex items-center gap-3 rounded-lg border p-3.5 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/20",
                            active
                              ? "border-brand bg-brand-soft/70 ring-3 ring-brand/10"
                              : "border-line bg-surface hover:border-ink/15 hover:bg-cream",
                          )}
                        >
                          <span
                            className={cn(
                              "flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors",
                              active ? "bg-brand-solid text-white" : "bg-paper text-muted",
                            )}
                          >
                            <Icon name={option.icon} size={18} />
                          </span>
                          <span className="min-w-0">
                            <span
                              className={cn(
                                "block text-[13px] font-bold",
                                active ? "text-ink" : "text-ink-soft",
                              )}
                            >
                              {option.title}
                            </span>
                            <span className="mt-0.5 block text-[11px] text-muted">
                              {option.subtitle}
                            </span>
                          </span>
                          <span
                            className={cn(
                              "ml-auto flex size-5 shrink-0 items-center justify-center rounded-full border transition-all",
                              active
                                ? "border-brand bg-brand-solid text-white"
                              : "border-ink/15 bg-surface text-transparent",
                            )}
                          >
                            <Icon name="check" size={11} strokeWidth={2.8} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                {role === "student" ? (
                  <div className="mt-5 animate-fade-up">
                    <label htmlFor="group_name" className="field-label">
                      Группа
                    </label>
                    <input
                      id="group_name"
                      name="group_name"
                      value={groupName}
                      onChange={(event) => {
                        setGroupName(event.target.value);
                        if (fieldErrors.groupName) {
                          setFieldErrors((current) => ({ ...current, groupName: undefined }));
                        }
                      }}
                      autoComplete="off"
                      maxLength={40}
                      placeholder="Например, ИС-21"
                      className="field-input"
                      aria-invalid={Boolean(fieldErrors.groupName)}
                    />
                    {fieldErrors.groupName ? (
                      <p className="mt-1.5 text-[12px] text-red">{fieldErrors.groupName}</p>
                    ) : (
                      <p className="mt-1.5 text-[12px] text-muted">
                        Как в расписании — администратор увидит её в заявке.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="mt-5 flex animate-fade-up items-start gap-2.5 rounded-2xl bg-teal-soft/70 px-4 py-3 text-[12px] leading-5 text-teal">
                    <Icon name="info" size={16} className="mt-0.5 shrink-0" />
                    Группа не нужна: для преподавателя в заявке будет указана роль.
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="mt-5 flex items-start gap-2.5 rounded-2xl border border-red/20 bg-red-soft px-3.5 py-3 text-[13px] leading-5 text-red"
                  >
                    <Icon name="alertCircle" size={17} className="mt-0.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-brand mt-6 h-12 w-full rounded-lg py-3 text-[14px]"
                >
                  {submitting ? (
                    <>
                      <Spinner size={17} />
                      Сохраняем профиль…
                    </>
                  ) : (
                    <>
                      Перейти к карте
                      <Icon name="arrowRight" size={17} />
                    </>
                  )}
                </button>
                <p className="mt-3 text-center text-[11px] text-muted">
                  Данные профиля увидит администратор сервиса.
                </p>
              </form>
            </section>
          </div>
        </div>

        <p className="text-center text-[11px] text-muted/80">
          {PROJECT_NAME} · сервис неисправностей академии
        </p>
      </div>
    </main>
  );
}
