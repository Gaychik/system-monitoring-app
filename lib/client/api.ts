export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code = "UNKNOWN_ERROR", status = 0) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
  }
}

function extractError(json: unknown): { code?: string; message?: string } {
  if (json && typeof json === "object" && "error" in json) {
    const error = (json as { error?: unknown }).error;
    if (error && typeof error === "object") {
      const { code, message } = error as { code?: unknown; message?: unknown };
      return {
        code: typeof code === "string" ? code : undefined,
        message: typeof message === "string" ? message : undefined,
      };
    }
  }
  return {};
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function throwIfError(response: Response, json: unknown): void {
  const isEnvelopeError =
    json && typeof json === "object" && "success" in json && (json as { success?: unknown }).success === false;
  if (response.ok && !isEnvelopeError) return;
  const { code, message } = extractError(json);
  throw new ApiClientError(
    message ?? "Не удалось выполнить запрос. Попробуйте ещё раз.",
    code ?? `HTTP_${response.status}`,
    response.status,
  );
}

/** Запрос к API с единым форматом success/data. Возвращает data. */
export async function apiRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      credentials: "same-origin",
      headers: {
        ...(init.body && !(init.body instanceof FormData)
          ? { "Content-Type": "application/json" }
          : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiClientError(
      "Не удалось связаться с сервером. Проверьте подключение и попробуйте ещё раз.",
      "NETWORK_ERROR",
    );
  }
  const json = await readJson(response);
  throwIfError(response, json);
  if (json && typeof json === "object" && "success" in json) {
    return (json as unknown as { data: T }).data;
  }
  return json as T;
}

/**
 * Запрос к эндпоинту без envelope (например, /api/ai/analyze-ticket,
 * который по ТЗ возвращает чистый JSON-контракт Qwen).
 */
export async function apiRaw<T>(url: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      credentials: "same-origin",
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiClientError(
      "Не удалось связаться с сервером. Проверьте подключение и попробуйте ещё раз.",
      "NETWORK_ERROR",
    );
  }
  const json = await readJson(response);
  throwIfError(response, json);
  return json as T;
}
