import type { ApiErrorCode } from "@/lib/types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;

  constructor(status: number, code: ApiErrorCode, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function badRequest(message: string, code: ApiErrorCode = "VALIDATION_ERROR"): ApiError {
  return new ApiError(400, code, message);
}

export function unauthorized(message = "Требуется авторизация."): ApiError {
  return new ApiError(401, "UNAUTHORIZED", message);
}

export function forbidden(message = "Недостаточно прав."): ApiError {
  return new ApiError(403, "FORBIDDEN", message);
}

export function notFound(message: string, code: ApiErrorCode = "NOT_FOUND"): ApiError {
  return new ApiError(404, code, message);
}
