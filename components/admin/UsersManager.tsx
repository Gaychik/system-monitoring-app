"use client";

import { useCallback, useEffect, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { ProviderMark } from "@/components/ui/ProviderMark";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { apiRequest } from "@/lib/client/api";
import { initialsOf } from "@/lib/domain/user";
import type { User, UserRole } from "@/lib/types";

const ROLE_LABELS: Record<UserRole, string> = {
  student: "Студент",
  teacher: "Преподаватель",
  admin: "Администратор",
};

interface UsersManagerProps {
  currentUserId: number;
}

export function UsersManager({ currentUserId }: UsersManagerProps) {
  const { toast } = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ users: User[] }>("/api/admin/users", {
        cache: "no-store",
      });
      setUsers(data.users);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Не удалось загрузить пользователей.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateRole = async (user: User, role: UserRole) => {
    if (savingId !== null || role === user.role) return;
    setSavingId(user.id);
    try {
      const updated = await apiRequest<User>(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      setUsers((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      toast({
        title: `${updated.first_name} ${updated.last_name}`.trim() || "Пользователь",
        description: `Новая роль: ${ROLE_LABELS[updated.role].toLowerCase()}.`,
        tone: "success",
      });
    } catch (updateError) {
      toast({
        title: "Не удалось изменить роль",
        description:
          updateError instanceof Error ? updateError.message : "Попробуйте ещё раз.",
        tone: "error",
      });
    } finally {
      setSavingId(null);
    }
  };

  if (loading && users.length === 0) {
    return (
      <div className="panel overflow-hidden">
        <div className="space-y-4 p-5">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex items-center gap-3">
              <div className="skeleton size-10 rounded-full" />
              <div className="skeleton h-4 w-40" />
              <div className="skeleton ml-auto h-9 w-36" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <section aria-label="Управление пользователями">
      <div className="flex flex-col gap-2">
        <p className="eyebrow">
          <Icon name="users" size={14} />
          Пользователи
        </p>
        <h2 className="font-display text-[26px] font-bold text-ink sm:text-[30px]">
          Учётные записи
        </h2>
        <p className="max-w-[620px] text-[13px] leading-5 text-muted">
          Список пользователей, их роли и привязанные мессенджеры. Роль
          администратора открывает эту панель; студент и преподаватель видят
          только свой профиль и свои заявки.
        </p>
      </div>

      {error && users.length === 0 ? (
        <div className="mt-5">
          <EmptyState
            icon="alertTriangle"
            tone="danger"
            title="Не удалось загрузить пользователей"
            description={error}
            action={
              <button type="button" onClick={() => void load()} className="btn-primary">
                <Icon name="refresh" size={16} />
                Попробовать снова
              </button>
            }
          />
        </div>
      ) : users.length === 0 ? (
        <div className="mt-5">
          <EmptyState
            icon="users"
            title="Пользователей пока нет"
            description="Как только кто-то войдёт через Telegram или Max, он появится в этом списке."
          />
        </div>
      ) : (
        <div className="panel mt-5 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead className="border-b border-line bg-cream/60">
                <tr className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                  <th className="px-4 py-3">Пользователь</th>
                  <th className="px-4 py-3">Роль</th>
                  <th className="px-4 py-3">Группа</th>
                  <th className="px-4 py-3">Мессенджеры</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {users.map((user) => {
                  const fullName =
                    `${user.first_name} ${user.last_name}`.trim() ||
                    user.username ||
                    "Без имени";
                  const saving = savingId === user.id;
                  return (
                    <tr key={user.id} className="text-[12px] text-ink-soft">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar
                            initials={initialsOf(user.first_name, user.last_name)}
                            size="sm"
                            tone={user.role === "admin" ? "admin" : "brand"}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-semibold text-ink">
                              {fullName}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-muted">
                              {user.username ? `@${user.username}` : "без username"}
                              {user.id === currentUserId ? " · это вы" : ""}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <label htmlFor={`role-${user.id}`} className="sr-only">
                            Роль пользователя {fullName}
                          </label>
                          <select
                            id={`role-${user.id}`}
                            value={user.role}
                            onChange={(event) =>
                              void updateRole(user, event.target.value as UserRole)
                            }
                            disabled={
                              savingId !== null ||
                              (user.id === currentUserId && user.role === "admin")
                            }
                            title={
                              user.id === currentUserId && user.role === "admin"
                                ? "Собственную роль администратора изменить нельзя"
                                : undefined
                            }
                            className="field-input select-field h-9 w-[160px] py-0 text-[12px]"
                          >
                            {Object.entries(ROLE_LABELS).map(([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ))}
                          </select>
                          {saving && <Spinner size={14} />}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted">
                        {user.role === "student" ? user.group_name ?? "—" : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                          <span className="inline-flex items-center gap-1.5">
                            <ProviderMark provider="telegram" size={20} />
                            <span className={user.telegram_id ? "text-ink-soft" : "text-muted"}>
                              {user.telegram_id ? "Telegram" : "Telegram —"}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <ProviderMark provider="max" size={20} />
                            <span className={user.max_id ? "text-ink-soft" : "text-muted"}>
                              {user.max_id ? "Max" : "Max —"}
                            </span>
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
