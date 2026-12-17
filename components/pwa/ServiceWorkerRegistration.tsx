"use client";

import { useEffect } from "react";

export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    const enabled =
      process.env.NODE_ENV === "production" ||
      process.env.NEXT_PUBLIC_SW_IN_DEV === "true";
    if (!enabled) return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // В dev/preview Service Worker может быть недоступен — интерфейс не ломаем.
      });
    };

    if (document.readyState === "complete") {
      register();
    } else {
      window.addEventListener("load", register);
    }
    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
