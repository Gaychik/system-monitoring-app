"use client";

import { useId } from "react";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  busy = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const titleId = useId();
  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      labelledBy={titleId}
      className="max-w-[440px]"
    >
      <div className="p-5 sm:p-6">
        <h2 id={titleId} className="font-display text-[24px] font-bold leading-tight text-ink">
          {title}
        </h2>
        <p className="mt-2 text-[13px] leading-6 text-muted">{description}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="btn-outline"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-red px-4 text-[13px] font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy && <Spinner size={15} />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
