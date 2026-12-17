"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";

export type ToastTone = "success" | "error" | "info";

export interface ToastOptions {
  title: string;
  description?: string;
  tone?: ToastTone;
  duration?: number;
}

interface ToastItem extends Required<Pick<ToastOptions, "title" | "tone" | "duration">> {
  id: string;
  description?: string;
}

interface ToastContextValue {
  toast: (options: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_STYLES: Record<ToastTone, { icon: "checkCircle" | "alertCircle" | "info"; wrap: string; iconWrap: string }> = {
  success: {
    icon: "checkCircle",
    wrap: "border-green/20",
    iconWrap: "bg-green-soft text-green",
  },
  error: {
    icon: "alertCircle",
    wrap: "border-red/20",
    iconWrap: "bg-red-soft text-red",
  },
  info: {
    icon: "info",
    wrap: "border-brand/20",
    iconWrap: "bg-brand-soft text-brand",
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const remove = useCallback((id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (options: ToastOptions) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const item: ToastItem = {
        id,
        title: options.title,
        description: options.description,
        tone: options.tone ?? "info",
        duration: options.duration ?? 4200,
      };
      setItems((current) => [...current.slice(-2), item]);
      window.setTimeout(() => {
        setItems((current) => current.filter((entry) => entry.id !== id));
      }, item.duration);
    },
    [],
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-3 top-3 z-[300] flex flex-col items-center gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:top-auto sm:items-end"
        aria-live="polite"
      >
        {items.map((item) => {
          const style = TONE_STYLES[item.tone];
          return (
            <div
              key={item.id}
              role={item.tone === "error" ? "alert" : "status"}
              className={cn(
                "pointer-events-auto flex w-full max-w-[380px] animate-fade-up items-start gap-3 rounded-lg border bg-surface/95 p-3.5 pr-2.5 shadow-float backdrop-blur-xl",
                style.wrap,
              )}
            >
              <span
                className={cn(
                  "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl",
                  style.iconWrap,
                )}
              >
                <Icon name={style.icon} size={17} />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="text-[13px] font-bold leading-5 text-ink">{item.title}</p>
                {item.description && (
                  <p className="mt-0.5 text-[12px] leading-4 text-muted">{item.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => remove(item.id)}
                className="icon-button size-7 rounded-lg"
                aria-label="Закрыть уведомление"
              >
                <Icon name="x" size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}
