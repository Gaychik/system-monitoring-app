"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { apiRequest } from "@/lib/client/api";
import type { AdminSettingsData, SystemSettings } from "@/lib/types";

interface SettingsForm {
  yellow: string;
  red: string;
  critical: boolean;
  ai: boolean;
  refresh: string;
}

function formFrom(settings: SystemSettings): SettingsForm {
  return {
    yellow: String(settings.room_color.yellow_threshold),
    red: String(settings.room_color.red_threshold),
    critical: settings.room_color.critical_forces_red,
    ai: settings.ai_analysis_enabled,
    refresh: String(settings.map_refresh_seconds),
  };
}

export function SettingsManager() {
  const { toast } = useToast();
  const [settings, setSettings] = useState<AdminSettingsData | null>(null);
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<AdminSettingsData>("/api/admin/settings", {
        cache: "no-store",
      });
      setSettings(data);
      setForm(formFrom(data.settings));
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Не удалось загрузить настройки.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form || saving) return;
    setSaving(true);
    try {
      const updated = await apiRequest<SystemSettings>("/api/admin/settings", {
        method: "PATCH",
        body: JSON.stringify({
          room_color: {
            yellow_threshold: Number(form.yellow),
            red_threshold: Number(form.red),
            critical_forces_red: form.critical,
          },
          ai_analysis_enabled: form.ai,
          map_refresh_seconds: Number(form.refresh),
        }),
      });
      setSettings((current) =>
        current ? { ...current, settings: updated } : current,
      );
      setForm(formFrom(updated));
      toast({ title: "Настройки сохранены", tone: "success" });
    } catch (saveError) {
      toast({
        title: "Не удалось сохранить настройки",
        description:
          saveError instanceof Error ? saveError.message : "Попробуйте ещё раз.",
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading && !form) {
    return (
      <div className="panel p-5">
        <div className="skeleton h-6 w-40" />
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="skeleton h-16" />
          <div className="skeleton h-16" />
        </div>
      </div>
    );
  }

  if (error && !form) {
    return (
      <EmptyState
        icon="alertTriangle"
        tone="danger"
        title="Не удалось загрузить настройки"
        description={error}
        action={
          <button type="button" onClick={() => void load()} className="btn-primary">
            <Icon name="refresh" size={16} />
            Попробовать снова
          </button>
        }
      />
    );
  }

  if (!form || !settings) return null;

  return (
    <section aria-label="Настройки системы">
      <div>
        <p className="eyebrow">
          <Icon name="settings" size={14} />
          Настройки
        </p>
        <h2 className="mt-1.5 font-display text-[26px] font-bold text-ink sm:text-[30px]">
          Правила и параметры
        </h2>
        <p className="mt-1.5 max-w-[620px] text-[13px] leading-5 text-muted">
          Пороги цветов аудиторий и базовые параметры сервиса. Индивидуальные
          пороги можно задать в карточке конкретной аудитории.
        </p>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)]">
        <form onSubmit={(event) => void submit(event)} className="panel p-5 sm:p-6">
          <h3 className="text-[14px] font-semibold text-ink">Цветовая логика аудиторий</h3>
          <p className="mt-1.5 text-[12px] leading-5 text-muted">
            Считаются ПК со статусом «есть заявка» или «требует внимания», а также
            открытые заявки. Значение по умолчанию из ТЗ: 1 → жёлтый, 3 → красный.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="settings-yellow" className="field-label">
                Проблемных ПК для жёлтого
              </label>
              <input
                id="settings-yellow"
                type="number"
                min={1}
                max={100}
                value={form.yellow}
                onChange={(event) =>
                  setForm((current) =>
                    current ? { ...current, yellow: event.target.value } : current,
                  )
                }
                className="field-input"
                required
              />
            </div>
            <div>
              <label htmlFor="settings-red" className="field-label">
                Проблемных ПК для красного
              </label>
              <input
                id="settings-red"
                type="number"
                min={1}
                max={100}
                value={form.red}
                onChange={(event) =>
                  setForm((current) =>
                    current ? { ...current, red: event.target.value } : current,
                  )
                }
                className="field-input"
                required
              />
            </div>
          </div>

          <label className="mt-4 flex items-start gap-3 rounded-lg border border-line bg-cream/50 p-3.5">
            <input
              type="checkbox"
              checked={form.critical}
              onChange={(event) =>
                setForm((current) =>
                  current ? { ...current, critical: event.target.checked } : current,
                )
              }
              className="mt-0.5 size-4 accent-[var(--color-brand-solid)]"
            />
            <span>
              <span className="block text-[13px] font-semibold text-ink">
                Critical-заявка сразу делает аудиторию красной
              </span>
              <span className="mt-0.5 block text-[11px] leading-5 text-muted">
                Если выключить, цвет будет зависеть только от числа проблемных ПК.
              </span>
            </span>
          </label>

          <div className="mt-6 border-t border-line pt-5">
            <h3 className="text-[14px] font-semibold text-ink">Базовые параметры</h3>
            <label className="mt-4 flex items-start gap-3 rounded-lg border border-line bg-cream/50 p-3.5">
              <input
                type="checkbox"
                checked={form.ai}
                onChange={(event) =>
                  setForm((current) =>
                    current ? { ...current, ai: event.target.checked } : current,
                  )
                }
                className="mt-0.5 size-4 accent-[var(--color-brand-solid)]"
              />
              <span>
                <span className="block text-[13px] font-semibold text-ink">
                  ИИ-анализ заявок включён
                </span>
                <span className="mt-0.5 block text-[11px] leading-5 text-muted">
                  Если выключить, заявка сразу уходит администратору без анализа
                  и карточки самопомощи.
                </span>
              </span>
            </label>
            <div className="mt-4 max-w-[260px]">
              <label htmlFor="settings-refresh" className="field-label">
                Автообновление карты, секунд
              </label>
              <input
                id="settings-refresh"
                type="number"
                min={10}
                max={600}
                value={form.refresh}
                onChange={(event) =>
                  setForm((current) =>
                    current ? { ...current, refresh: event.target.value } : current,
                  )
                }
                className="field-input"
                required
              />
            </div>
          </div>

          <div className="mt-6 flex justify-end">
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? <Spinner size={16} /> : <Icon name="check" size={16} />}
              Сохранить настройки
            </button>
          </div>
        </form>

        <aside className="panel h-fit p-5">
          <h3 className="text-[12px] font-semibold uppercase tracking-[0.1em] text-muted">
            Системная информация
          </h3>
          <dl className="mt-4 space-y-3 text-[12px]">
            {(
              [
                ["Проект", settings.system.project_name],
                [
                  "Хранилище",
                  settings.system.storage === "mock" ? "локальная мок-БД" : "PostgreSQL",
                ],
                ["API_URL", settings.system.api_url ?? "не задан"],
                [
                  "Локальный вход",
                  settings.system.mock_auth_enabled ? "включён" : "выключен",
                ],
                ["ИИ", settings.system.ai_mode === "mock" ? "заглушка" : "Qwen"],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="border-b border-line pb-3 last:border-0 last:pb-0">
                <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  {label}
                </dt>
                <dd className="mt-1 break-all font-mono text-[11px] text-ink-soft">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>
    </section>
  );
}
