import { ApiClientError } from "@/lib/client/api";
import type { TicketCreateResult } from "@/lib/types";

interface Envelope {
  success?: boolean;
  data?: TicketCreateResult;
  error?: { code?: string; message?: string };
}

/** Загрузка заявки через XHR: нужен прогресс для видео до 50 МБ. */
export function uploadTicket(
  formData: FormData,
  onProgress?: (percent: number) => void,
): Promise<TicketCreateResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/tickets");
    xhr.withCredentials = true;
    xhr.responseType = "text";
    xhr.timeout = 180_000;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      let envelope: Envelope | null = null;
      try {
        envelope = JSON.parse(xhr.responseText) as Envelope;
      } catch {
        envelope = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && envelope?.success && envelope.data) {
        onProgress?.(100);
        resolve(envelope.data);
        return;
      }
      reject(
        new ApiClientError(
          envelope?.error?.message ?? "Не удалось отправить заявку. Попробуйте ещё раз.",
          envelope?.error?.code ?? `HTTP_${xhr.status}`,
          xhr.status,
        ),
      );
    };
    xhr.onerror = () => {
      reject(
        new ApiClientError(
          "Соединение прервалось. Проверьте интернет и попробуйте снова.",
          "NETWORK_ERROR",
        ),
      );
    };
    xhr.ontimeout = () => {
      reject(
        new ApiClientError(
          "Сервер слишком долго отвечает. Попробуйте отправить заявку ещё раз.",
          "TIMEOUT",
        ),
      );
    };
    xhr.send(formData);
  });
}
