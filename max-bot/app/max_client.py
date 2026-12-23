"""Async HTTP client for the Max Bot API (long polling, messaging, callbacks)."""

from __future__ import annotations

import logging
from typing import Any

import httpx

logger = logging.getLogger(__name__)


class MaxApiError(Exception):
    """Raised when the Max Bot API returns an error or network failure."""

    def __init__(self, message: str, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class MaxBotClient:
    """Minimal async client for the Max Bot REST API."""

    def __init__(
        self,
        token: str,
        base_url: str = "https://platform-api.max.ru",
        timeout_seconds: float = 35.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self._client = httpx.AsyncClient(
            base_url=self.base_url,
            timeout=httpx.Timeout(timeout_seconds),
            headers={
                "Authorization": token,
                "Content-Type": "application/json; charset=utf-8",
            },
            transport=transport,
        )

    async def aclose(self) -> None:
        """Close underlying HTTPX AsyncClient."""
        await self._client.aclose()

    async def _request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        json: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        try:
            response = await self._client.request(
                method=method,
                url=path,
                params=params,
                json=json,
            )
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            raise MaxApiError(f"Max API request failed: {exc}") from exc

        if response.status_code >= 400:
            raise MaxApiError(
                f"Max API error status={response.status_code}",
                status_code=response.status_code,
            )

        if not response.content:
            return {}
        try:
            data = response.json()
            return data if isinstance(data, dict) else {"result": data}
        except ValueError:
            return {}

    async def get_me(self) -> dict[str, Any]:
        """Fetch current bot profile via GET /me."""
        return await self._request("GET", "/me")

    async def set_commands(self, commands: list[dict[str, str]]) -> dict[str, Any]:
        """Register slash command menu via PATCH /me/commands (fallback PATCH /me)."""
        try:
            return await self._request("PATCH", "/me/commands", json={"commands": commands})
        except MaxApiError as exc:
            if exc.status_code in (404, 405):
                return await self._request("PATCH", "/me", json={"commands": commands})
            raise

    async def get_updates(
        self,
        marker: int | None = None,
        timeout: int = 30,
    ) -> dict[str, Any]:
        """Fetch updates via long polling (GET /updates)."""
        params: dict[str, Any] = {"timeout": timeout}
        if marker is not None:
            params["marker"] = marker
        return await self._request("GET", "/updates", params=params)

    async def send_message(
        self,
        *,
        chat_id: int | None = None,
        user_id: int | None = None,
        text: str,
        attachments: list[dict[str, Any]] | None = None,
        text_format: str | None = None,
    ) -> dict[str, Any]:
        """Send a message to a Max chat or user (POST /messages)."""
        params: dict[str, Any] = {}
        if chat_id is not None:
            params["chat_id"] = chat_id
        elif user_id is not None:
            params["user_id"] = user_id

        body: dict[str, Any] = {"text": text}
        if attachments:
            body["attachments"] = attachments
        if text_format:
            body["format"] = text_format

        return await self._request("POST", "/messages", params=params, json=body)

    async def edit_message(
        self,
        *,
        message_id: str,
        text: str,
        attachments: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        """Edit an existing Max message (PUT /messages)."""
        body: dict[str, Any] = {
            "text": text,
            "attachments": attachments if attachments is not None else [],
        }
        return await self._request(
            "PUT",
            "/messages",
            params={"message_id": message_id},
            json=body,
        )

    async def answer_callback(
        self,
        *,
        callback_id: str,
        notification: str | None = None,
    ) -> dict[str, Any]:
        """Acknowledge an inline button callback (POST /answers)."""
        body: dict[str, Any] = {}
        if notification:
            body["notification"] = notification
        return await self._request(
            "POST",
            "/answers",
            params={"callback_id": callback_id},
            json=body,
        )
