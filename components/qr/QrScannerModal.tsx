"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Html5Qrcode } from "html5-qrcode";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { ApiClientError, apiRequest } from "@/lib/client/api";
import { parseQrPayload } from "@/lib/client/qr";
import type { RoomSummary, Workstation } from "@/lib/types";

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
}

interface QrLookup {
  workstation: Workstation;
  room: RoomSummary;
}

type ScanStatus = "starting" | "scanning" | "resolving" | "error";

function cameraErrorMessage(error: unknown): string {
  const name =
    error && typeof error === "object" && "name" in error
      ? String((error as { name?: unknown }).name)
      : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Браузер не получил доступ к камере. Разрешите камеру в настройках сайта и попробуйте снова.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "Камера не найдена. QR-код можно ввести вручную в поле ниже.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Камера занята другим приложением. Закройте его и попробуйте снова.";
  }
  return "Не удалось запустить камеру. Попробуйте ещё раз или введите код вручную.";
}

function ScannerContent({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [status, setStatus] = useState<ScanStatus>("starting");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [manualValue, setManualValue] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const resolvedRef = useRef(false);

  const stopScanner = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (!instance) return;
    try {
      await instance.stop();
    } catch {
      // Сканер мог ещё не успеть запуститься.
    }
    try {
      instance.clear();
    } catch {
      // DOM уже размонтирован.
    }
  }, []);

  const resolveToken = useCallback(
    async (rawValue: string) => {
      const token = parseQrPayload(rawValue);
      if (!token) {
        setStatus("error");
        setErrorMessage(
          "Это не похоже на код нашего сервиса. Проверьте QR на мониторе или введите код вручную.",
        );
        resolvedRef.current = false;
        return;
      }
      setStatus("resolving");
      setErrorMessage(null);
      try {
        const found = await apiRequest<QrLookup>(
          `/api/workstations/by-qr/${encodeURIComponent(token)}`,
          { cache: "no-store" },
        );
        onCloseRef.current();
        router.push(
          `/rooms/${found.room.id}?workstation=${found.workstation.id}`,
        );
      } catch (error) {
        if (error instanceof ApiClientError && error.code === "QR_NOT_FOUND") {
          setErrorMessage(
            "QR-код не найден в системе. Возможно, монитор ещё не добавлен в карту.",
          );
        } else {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Не удалось проверить QR-код. Попробуйте ещё раз.",
          );
        }
        setStatus("error");
        resolvedRef.current = false;
      }
    },
    [router],
  );

  useEffect(() => {
    resolvedRef.current = false;
    setStatus("starting");
    setErrorMessage(null);
    let cancelled = false;

    const start = async () => {
      if (!window.isSecureContext) {
        setStatus("error");
        setErrorMessage(
          "Камера доступна только по HTTPS или на localhost. Код с QR можно ввести вручную.",
        );
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("error");
        setErrorMessage(
          "Этот браузер не умеет работать с камерой. Введите код с QR вручную.",
        );
        return;
      }
      try {
        const mod = await import("html5-qrcode");
        if (cancelled) return;
        const scanner = new mod.Html5Qrcode("qr-scanner-region", {
          verbose: false,
          formatsToSupport: [mod.Html5QrcodeSupportedFormats.QR_CODE],
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        });
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: (viewWidth, viewHeight) => {
              const min = Math.min(viewWidth, viewHeight);
              const size = Math.max(140, Math.floor(min * 0.66));
              return {
                width: Math.min(size, viewWidth - 20),
                height: Math.min(size, viewHeight - 20),
              };
            },
            aspectRatio: 1,
          },
          (decodedText) => {
            if (resolvedRef.current) return;
            resolvedRef.current = true;
            void stopScanner().then(() => resolveToken(decodedText));
          },
          () => undefined,
        );
        if (cancelled) {
          await stopScanner();
          return;
        }
        setStatus("scanning");
      } catch (error) {
        if (cancelled) return;
        scannerRef.current = null;
        setStatus("error");
        setErrorMessage(cameraErrorMessage(error));
      }
    };

    void start();
    return () => {
      cancelled = true;
      void stopScanner();
    };
  }, [attempt, resolveToken, stopScanner]);

  const retry = () => {
    setAttempt((value) => value + 1);
  };

  const handleManualSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = manualValue.trim();
    if (!value) {
      setManualError("Введите код с QR-кода.");
      return;
    }
    setManualError(null);
    resolvedRef.current = true;
    await stopScanner();
    await resolveToken(value);
  };

  return (
    <div className="p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-brand-solid text-white shadow-button">
            <Icon name="qr" size={22} />
          </span>
          <div>
            <h2
              id="qr-modal-title"
              className="font-display text-[24px] font-bold leading-tight tracking-[-0.01em] text-ink"
            >
              Сканировать QR
            </h2>
            <p className="mt-0.5 text-[12px] text-muted">
              Наведите камеру на наклейку монитора
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="icon-button -mr-1 -mt-1"
          aria-label="Закрыть сканер"
        >
          <Icon name="x" size={19} />
        </button>
      </div>

      <div className="relative mt-5 overflow-hidden rounded-lg bg-night">
        <div
          id="qr-scanner-region"
          className="aspect-square w-full"
          aria-hidden="true"
        />

        {status === "starting" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-night text-white">
            <Spinner size={26} className="text-white/80" />
            <p className="text-[12px] font-semibold text-white/70">Включаем камеру…</p>
            <p className="max-w-[240px] text-center text-[11px] leading-5 text-white/35">
              Разрешите доступ к камере в появившемся запросе браузера
            </p>
          </div>
        )}

        {status === "scanning" && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="relative size-[62%] rounded-lg border border-white/75 shadow-[0_0_0_9999px_rgba(12,18,32,0.28)]">
              <span className="absolute -left-px -top-px size-7 rounded-tl-[18px] border-l-[3px] border-t-[3px] border-[#ffc35c]" />
              <span className="absolute -right-px -top-px size-7 rounded-tr-[18px] border-r-[3px] border-t-[3px] border-[#ffc35c]" />
              <span className="absolute -bottom-px -left-px size-7 rounded-bl-[18px] border-b-[3px] border-l-[3px] border-[#ffc35c]" />
              <span className="absolute -bottom-px -right-px size-7 rounded-br-[18px] border-b-[3px] border-r-[3px] border-[#ffc35c]" />
              <span className="absolute inset-x-8 top-1/2 h-px animate-pulse bg-[#ffc35c]/70" />
            </div>
          </div>
        )}

        {status === "resolving" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/75 text-white backdrop-blur-sm">
            <Spinner size={26} />
            <p className="text-[12px] font-semibold text-white/80">Ищем компьютер…</p>
          </div>
        )}

        {status === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-night px-6 text-center text-white">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-red-400/15 text-red-300">
              <Icon name="alertTriangle" size={25} />
            </span>
            <p className="max-w-[300px] text-[12px] leading-5 text-white/70">
              {errorMessage}
            </p>
            <button
              type="button"
              onClick={retry}
              className="mt-1 inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.08] px-3.5 py-2 text-[12px] font-bold text-white transition hover:bg-white/[0.14]"
            >
              <Icon name="refresh" size={14} />
              Повторить сканирование
            </button>
          </div>
        )}
      </div>

      <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-teal-soft/70 px-3.5 py-3 text-[12px] leading-5 text-teal">
        <Icon name="info" size={16} className="mt-0.5 shrink-0" />
        QR-код на мониторе сразу откроет нужную аудиторию и выделит этот ПК на
        схеме. Ручной поиск не понадобится.
      </div>

      <div className="mt-5 flex items-center gap-3">
        <span className="h-px flex-1 bg-ink/[0.08]" />
        <span className="text-[10px] font-bold uppercase tracking-[0.13em] text-muted">
          или введите код
        </span>
        <span className="h-px flex-1 bg-ink/[0.08]" />
      </div>

      <form onSubmit={(event) => void handleManualSubmit(event)} className="mt-3">
        <label htmlFor="qr-manual-input" className="sr-only">
          Код с QR-наклейки
        </label>
        <div className="flex gap-2">
          <input
            id="qr-manual-input"
            value={manualValue}
            onChange={(event) => {
              setManualValue(event.target.value);
              if (manualError) setManualError(null);
            }}
            placeholder="Код с наклейки, например 6ecf9552…"
            className="field-input min-w-0 flex-1 font-mono text-[13px]"
            autoComplete="off"
            spellCheck={false}
            disabled={status === "resolving"}
          />
          <button
            type="submit"
            disabled={status === "resolving"}
            className="btn-outline h-[50px] shrink-0 rounded-2xl px-4"
          >
            Найти
          </button>
        </div>
        {manualError && (
          <p role="alert" className="mt-2 text-[12px] text-red">
            {manualError}
          </p>
        )}
      </form>
    </div>
  );
}

export function QrScannerModal({ open, onClose }: QrScannerModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="qr-modal-title"
      className="max-w-[520px]"
    >
      <ScannerContent onClose={onClose} />
    </Modal>
  );
}
