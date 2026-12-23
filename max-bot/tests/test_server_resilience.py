"""Tests for server-side resilience of the MAX bot polling loop."""

from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock

import pytest

from app.config import Settings
from app.main import poll_updates
from app.max_client import MaxApiError


def make_settings() -> Settings:
    return Settings(
        BOT_TOKEN="max-secret-token",
        MAX_API_URL="https://platform-api.max.ru",
        API_URL="http://web:3000",
        INTERNAL_API_KEY="super-secret-internal-key",
        ADMIN_CHAT_ID=1001234567890,
        BOT_HTTP_PORT=3002,
        LOG_LEVEL="INFO",
        AUTH_TOKEN_TTL_SECONDS=300,
    )


@pytest.mark.asyncio
async def test_poll_updates_stops_on_unauthorized_and_requests_shutdown() -> None:
    """401/403 from Max API is fatal: stop polling and signal HTTP server to exit."""
    stop_event = asyncio.Event()
    shutdown_calls: list[bool] = []
    max_client = AsyncMock()
    max_client.get_updates.side_effect = MaxApiError("unauthorized", status_code=401)
    api_client = AsyncMock()

    await asyncio.wait_for(
        poll_updates(
            max_client,
            api_client,
            make_settings(),
            stop_event,
            shutdown=lambda: shutdown_calls.append(True),
        ),
        timeout=2.0,
    )

    assert stop_event.is_set()
    assert shutdown_calls == [True]


@pytest.mark.asyncio
async def test_poll_updates_survives_transient_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    """Transient network errors do not stop the polling loop; next update is processed."""
    stop_event = asyncio.Event()
    sleep_calls: list[float] = []

    async def fake_sleep(delay: float) -> None:
        sleep_calls.append(delay)

    monkeypatch.setattr(asyncio, "sleep", fake_sleep)

    calls = {"n": 0}

    async def get_updates(*_args, **_kwargs):
        calls["n"] += 1
        if calls["n"] == 1:
            raise MaxApiError("temporary network failure")
        stop_event.set()
        return {"updates": []}

    max_client = AsyncMock()
    max_client.get_updates.side_effect = get_updates
    api_client = AsyncMock()

    await asyncio.wait_for(
        poll_updates(max_client, api_client, make_settings(), stop_event),
        timeout=2.0,
    )

    assert calls["n"] == 2
    assert sleep_calls == [2.0]
