"use client";

import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import type { TicketCreateResult } from "@/lib/types";

interface TicketSuccessPanelProps {
  result: TicketCreateResult;
  onNew: () => void;
}

export function TicketSuccessPanel({ result, onNew }: TicketSuccessPanelProps) {
  const { ticket } = result;
  const workstations = ticket.workstations.map((station) => station.label).join(", ");
  return (
    <div className="relative animate-fade-up overflow-hidden">
      <div className="relative flex flex-col items-start">
        <span className="relative flex size-16 items-center justify-center">
          <span className="relative flex size-14 items-center justify-center rounded-full border border-green/25 bg-green-soft text-green">
            <Icon name="check" size={27} strokeWidth={2.4} />
          </span>
        </span>
        <p className="eyebrow mt-4">
          <Icon name="checkCircle" size={14} className="text-green" />
          Заявка создана
        </p>
        <h2 className="mt-2 font-display text-[28px] font-bold leading-[1.08] tracking-[-0.015em] text-ink">
          Заявка №{ticket.id} принята
        </h2>
        <p className="mt-2 text-[13px] leading-6 text-muted">
          Администратор увидит её в панели и получит уведомление. Мы сохранили
          описание и все вложения.
        </p>

        <div className="mt-5 grid w-full grid-cols-2 gap-2.5">
          <div className="rounded-2xl border border-line bg-surface p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">
              Аудитория
            </p>
            <p className="mt-1.5 text-[15px] font-semibold leading-tight tracking-tight text-ink">
              {ticket.room.title}
            </p>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">
              Статус
            </p>
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-bold text-brand">
              <span className="size-1.5 rounded-full bg-brand" />
              Новая
            </p>
          </div>
          <div className="col-span-2 rounded-2xl border border-line bg-surface p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">
              Компьютеры
            </p>
            <p className="mt-1.5 text-[13px] font-semibold text-ink">
              {workstations || "Вся аудитория"}
            </p>
          </div>
        </div>

        {ticket.ai_summary && (
          <div className="mt-3 w-full rounded-2xl bg-brand-soft/65 p-3.5">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-brand">
              <Icon name="info" size={13} />
              Резюме ИИ для администратора
            </p>
            <p className="mt-1.5 text-[12px] leading-5 text-ink-soft/75">
              {ticket.ai_summary}
            </p>
          </div>
        )}

        {ticket.attachments.length > 0 && (
          <p className="mt-3 flex items-center gap-2 text-[12px] text-muted">
            <Icon name="image" size={14} />
            Вложений: {ticket.attachments.length}
          </p>
        )}

        <div className="mt-6 flex w-full flex-col gap-2 sm:flex-row">
          <Link href="/tickets" className="btn-primary flex-1">
            Мои заявки
            <Icon name="arrowRight" size={16} />
          </Link>
          <button type="button" onClick={onNew} className="btn-outline flex-1">
            <Icon name="plus" size={16} />
            Новая заявка
          </button>
        </div>
      </div>
    </div>
  );
}

interface SolvedPanelProps {
  onNew: () => void;
}

export function SolvedPanel({ onNew }: SolvedPanelProps) {
  return (
    <div className="relative animate-fade-up overflow-hidden">
      <div className="relative flex flex-col items-start">
        <span className="relative flex size-16 items-center justify-center">
          <span className="relative flex size-14 items-center justify-center rounded-full border border-brand/20 bg-brand-soft text-brand">
            <Icon name="checkCircle" size={26} />
          </span>
        </span>
        <p className="eyebrow mt-4">
          <Icon name="bolt" size={14} className="text-brand" />
          Без заявки
        </p>
        <h2 className="mt-2 font-display text-[28px] font-bold leading-[1.08] tracking-[-0.015em] text-ink">
          Отлично, проблема решена
        </h2>
        <p className="mt-2 text-[13px] leading-6 text-muted">
          Мы не создавали заявку — значит, администратору не придётся
          отвлекаться. Если проблема вернётся, просто опишите её снова.
        </p>
        <div className="mt-5 flex w-full items-start gap-2.5 rounded-2xl border border-brand/10 bg-brand-soft/60 p-3.5 text-[12px] leading-5 text-brand-ink/80">
          <Icon name="info" size={16} className="mt-0.5 shrink-0" />
          Решение по совету ИИ учтено в статистике предотвращённых заявок.
        </div>
        <div className="mt-6 flex w-full flex-col gap-2">
          <button type="button" onClick={onNew} className="btn-primary flex-1">
            <Icon name="plus" size={16} />
            Сообщить о другой проблеме
          </button>
          <Link href="/map" className="btn-outline flex-1">
            К карте
          </Link>
        </div>
      </div>
    </div>
  );
}
