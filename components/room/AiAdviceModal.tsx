"use client";

import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import type { AiAnalysis } from "@/lib/types";

interface AiAdviceModalProps {
  open: boolean;
  analysis: AiAnalysis | null;
  busy: boolean;
  progress: number | null;
  error: string | null;
  onClose: () => void;
  onSolved: () => void;
  onSend: () => void;
}

export function AiAdviceModal({
  open,
  analysis,
  busy,
  progress,
  error,
  onClose,
  onSolved,
  onSend,
}: AiAdviceModalProps) {
  if (!analysis) return null;
  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="ai-advice-title"
      describedBy="ai-advice-description"
      className="max-w-[600px]"
    >
      <div>
        <div className="border-b border-line bg-surface px-5 pb-5 pt-5 sm:px-7 sm:pt-6">
          <div className="relative flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-md border border-line bg-cream px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              <Icon name="info" size={13} className="text-brand" />
              Совет ИИ-помощника
            </span>
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="flex size-9 items-center justify-center rounded-lg text-muted transition hover:bg-cream hover:text-ink disabled:opacity-30"
              aria-label="Закрыть совет"
            >
              <Icon name="x" size={18} />
            </button>
          </div>
          <h2
            id="ai-advice-title"
            className="relative mt-4 font-display text-[26px] font-bold leading-[1.1] tracking-[-0.015em] text-ink sm:text-[31px]"
          >
            {analysis.advice_title}
          </h2>
          <p
            id="ai-advice-description"
            className="relative mt-2 max-w-[460px] text-[13px] leading-5 text-muted"
          >
            Похоже, это можно решить прямо сейчас. Попробуйте шаги ниже — обычно
            помогает за минуту.
          </p>
        </div>

        <div className="px-5 py-5 sm:px-7 sm:py-6">
          <ol className="space-y-2.5">
            {analysis.advice_steps.map((step, index) => (
              <li
                key={`${index}-${step.slice(0, 20)}`}
                className="flex items-start gap-3 rounded-lg border border-line bg-surface p-3.5"
              >
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft font-mono text-[11px] font-bold text-brand">
                  {index + 1}
                </span>
                <p className="text-[13px] leading-5 text-ink-soft">{step}</p>
              </li>
            ))}
          </ol>

          <div className="mt-4 rounded-lg border border-line bg-cream p-3.5">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.13em] text-muted">
              <Icon name="clipboard" size={13} />
              Если понадобится администратор
            </p>
            <p className="mt-1.5 text-[12px] leading-5 text-ink-soft/70">
              {analysis.formatted_ticket.summary}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-2xl border border-red/20 bg-red-soft px-3.5 py-3 text-[12px] leading-5 text-red"
            >
              <Icon name="alertCircle" size={16} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={onSolved}
              disabled={busy}
              className="btn-outline h-11 border-green/25 bg-green-soft px-3 text-green hover:border-green/40 hover:bg-green-soft"
            >
              <Icon name="checkCircle" size={17} />
              Проблема решена
            </button>
            <button
              type="button"
              onClick={onSend}
              disabled={busy}
              className="btn-brand h-11 px-3"
            >
              {busy ? (
                <>
                  <Spinner size={16} />
                  {progress !== null && progress < 100
                    ? `Загрузка ${progress}%`
                    : "Отправляем…"}
                </>
              ) : (
                <>
                  <Icon name="send" size={15} />
                  Не помогло, отправить админу
                </>
              )}
            </button>
          </div>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-[11px] text-muted">
            <Icon name="info" size={12} />
            Совет сформирован с учётом данных компьютера и аудитории
          </p>
        </div>
      </div>
    </Modal>
  );
}
