"""Async HTTP client for communicating with the Next.js internal REST API."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from typing import Any, Literal

import httpx

logger = logging.getLogger(__name__)


@dataclass(slots=True)
class AuthConfirmResult:
    """Normalized result of POST /api/auth/confirm."""

    success: bool
    status_code: int
    error_code: str | None = None
    error_message: str | None = None
    is_new_user: bool = False
    is_network_error: bool = False


@dataclass(slots=True)
class TicketUpdateResult:
    """Normalized result of PATCH /api/internal/tickets/{id}/status."""

    success: bool
    status_code: int
    already_in_status: bool = False
    error_code: str | None = None
    error_message: str | None = None
    is_network_error: bool = False


class NextJsApiClient:
    """HTTPX client for Next.js REST API with timeout and exponential backoff retries."""

    def __init__(
        self,
        api_url: str,
        internal_api_key: str,
        provider: str = "telegram",
        timeout_seconds: float = 5.0,
        retry_delays: tuple[float, ...] = (1.0, 2.0, 4.0),
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.api_url = api_url.rstrip("/")
        self.internal_api_key = internal_api_key
        self.provider = provider
        self.retry_delays = retry_delays
        self._client = httpx.AsyncClient(
            base_url=self.api_url,
            timeout=httpx.Timeout(timeout_seconds),
            headers={
                "X-Internal-Api-Key": self.internal_api_key,
                "Content-Type": "application/json; charset=utf-8",
            },
            transport=transport,
        )

    async def aclose(self) -> None:
        """Close the underlying HTTPX AsyncClient."""
        await self._client.aclose()

    async def _request_with_retry(
        self,
        method: str,
        path: str,
        *,
        json: dict[str, Any] | None = None,
        params: dict[str, Any] | None = None,
    ) -> httpx.Response:
        """Execute an HTTP request retrying 5xx responses and network timeouts (1->2->4s)."""
        total_attempts = len(self.retry_delays) + 1
        last_exc: Exception | None = None

        for attempt in range(total_attempts):
            try:
                response = await self._client.request(
                    method=method,
                    url=path,
                    json=json,
                    params=params,
                )
                if response.status_code >= 500 and attempt < len(self.retry_delays):
                    delay = self.retry_delays[attempt]
                    logger.warning(
                        "Next.js API %s %s returned %s; retrying in %.1fs (attempt %d/%d)",
                        method,
                        path,
                        response.status_code,
                        delay,
                        attempt + 1,
                        total_attempts,
                    )
                    await asyncio.sleep(delay)
                    continue
                return response
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last_exc = exc
                if attempt < len(self.retry_delays):
                    delay = self.retry_delays[attempt]
                    logger.warning(
                        "Next.js API %s %s failed (%s); retrying in %.1fs (attempt %d/%d)",
                        method,
                        path,
                        exc.__class__.__name__,
                        delay,
                        attempt + 1,
                        total_attempts,
                    )
                    await asyncio.sleep(delay)
                    continue
                raise

        assert last_exc is not None
        raise last_exc

    @staticmethod
    def _parse_error_body(response: httpx.Response) -> tuple[str | None, str | None]:
        """Extract unified error code and message from JSON response if present."""
        try:
            payload = response.json()
        except ValueError:
            return None, None

        if not isinstance(payload, dict):
            return None, None

        error = payload.get("error")
        if isinstance(error, dict):
            code = error.get("code")
            message = error.get("message")
            return (
                str(code) if code is not None else None,
                str(message) if message is not None else None,
            )
        return None, None

    async def confirm_auth(
        self,
        *,
        token: str,
        messenger_user_id: str,
        username: str | None,
        first_name: str | None,
        last_name: str | None,
    ) -> AuthConfirmResult:
        """Confirm an authentication token for a messenger user."""
        body = {
            "token": token,
            "provider": self.provider,
            "messenger_user_id": str(messenger_user_id),
            "username": username[:64] if username else None,
            "first_name": first_name[:80] if first_name else None,
            "last_name": last_name[:80] if last_name else None,
        }
        try:
            response = await self._request_with_retry(
                "POST",
                "/api/auth/confirm",
                json=body,
            )
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            logger.error("POST /api/auth/confirm failed after retries: %s", exc)
            return AuthConfirmResult(
                success=False,
                status_code=0,
                is_network_error=True,
            )

        if response.status_code == 200:
            try:
                data = response.json()
            except ValueError:
                data = {}
            if isinstance(data, dict) and data.get("success") is True:
                inner = data.get("data") if isinstance(data.get("data"), dict) else {}
                return AuthConfirmResult(
                    success=True,
                    status_code=200,
                    is_new_user=bool(inner.get("is_new_user", False)),
                )

        error_code, error_message = self._parse_error_body(response)
        if response.status_code >= 500:
            logger.error(
                "POST /api/auth/confirm returned %s after retries: code=%s",
                response.status_code,
                error_code,
            )
            return AuthConfirmResult(
                success=False,
                status_code=response.status_code,
                error_code=error_code,
                error_message=error_message,
                is_network_error=True,
            )

        return AuthConfirmResult(
            success=False,
            status_code=response.status_code,
            error_code=error_code,
            error_message=error_message,
        )

    async def update_ticket_status(
        self,
        ticket_id: int,
        status: Literal["in_progress", "resolved"],
        admin_messenger_id: str,
    ) -> TicketUpdateResult:
        """Update ticket status via PATCH /api/internal/tickets/{ticket_id}/status."""
        path = f"/api/internal/tickets/{ticket_id}/status"
        try:
            response = await self._request_with_retry(
                "PATCH",
                path,
                json={
                    "status": status,
                    "provider": self.provider,
                    "admin_messenger_id": str(admin_messenger_id),
                },
            )
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            logger.error("PATCH %s failed after retries: %s", path, exc)
            return TicketUpdateResult(
                success=False,
                status_code=0,
                is_network_error=True,
                error_message="Сервис временно недоступен. Попробуйте позже.",
            )

        if response.status_code == 200:
            return TicketUpdateResult(success=True, status_code=200)

        error_code, error_message = self._parse_error_body(response)

        if response.status_code == 409 or error_code in {
            "ALREADY_IN_STATUS",
            "TICKET_ALREADY_IN_STATUS",
        }:
            return TicketUpdateResult(
                success=False,
                status_code=response.status_code,
                already_in_status=True,
                error_code=error_code,
                error_message=error_message or "Заявка уже в этом статусе",
            )

        if response.status_code == 403 or error_code == "NOT_AN_ADMIN":
            return TicketUpdateResult(
                success=False,
                status_code=response.status_code,
                error_code=error_code or "NOT_AN_ADMIN",
                error_message="Недостаточно прав: вы не являетесь администратором.",
            )

        if response.status_code == 404 or error_code == "TICKET_NOT_FOUND":
            return TicketUpdateResult(
                success=False,
                status_code=response.status_code,
                error_code=error_code or "TICKET_NOT_FOUND",
                error_message="Заявка не найдена.",
            )

        if response.status_code >= 500:
            logger.error("PATCH %s returned %s: code=%s", path, response.status_code, error_code)
            return TicketUpdateResult(
                success=False,
                status_code=response.status_code,
                error_code=error_code,
                error_message="Сервис временно недоступен. Попробуйте позже.",
                is_network_error=True,
            )

        return TicketUpdateResult(
            success=False,
            status_code=response.status_code,
            error_code=error_code,
            error_message=error_message or "Не удалось обновить статус заявки.",
        )
