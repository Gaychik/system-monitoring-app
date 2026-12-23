"""Tests for FastAPI POST /notify internal server."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from aiogram.exceptions import TelegramBadRequest

from app.config import Settings
from app.notify_server import create_notify_app


def make_settings() -> Settings:
    return Settings(
        BOT_TOKEN="123456:SECRET_BOT_TOKEN",
        API_URL="http://web:3000",
        INTERNAL_API_KEY="super-secret-internal-key",
        ADMIN_CHAT_ID=-1001234567890,
        BOT_HTTP_PORT=3001,
        LOG_LEVEL="INFO",
        AUTH_TOKEN_TTL_SECONDS=300,
    )


def sample_notify_payload() -> dict:
    return {
        "ticket_id": 42,
        "room_number": "305",
        "workstations": ["РС-01", "РС-04"],
        "author": {
            "first_name": "Иван",
            "last_name": "Петров",
            "role": "student",
            "group_name": "ИС-21",
        },
        "description": "Не включается монитор, мышка светится",
        "ai_summary": "Монитор Dell P2422H не подаёт признаков жизни...",
        "priority": "normal",
        "attachments": [
            {"file_url": "/uploads/2024/05/abc.jpg", "file_type": "image"},
            {"file_url": "/uploads/2024/05/def.mp4", "file_type": "video"},
        ],
        "admin_url": "https://help.academy.ru/admin/tickets/42",
    }


def make_mock_bot() -> AsyncMock:
    bot = AsyncMock()
    bot.send_message = AsyncMock(return_value=SimpleNamespace(message_id=98765))
    bot.send_photo = AsyncMock()
    bot.send_media_group = AsyncMock()
    bot.send_video = AsyncMock()
    return bot


@pytest.mark.asyncio
async def test_notify_missing_or_invalid_key_returns_401() -> None:
    bot = make_mock_bot()
    app = create_notify_app(bot=bot, settings=make_settings())

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://tg-bot:3001",
    ) as client:
        resp_missing = await client.post("/notify", json=sample_notify_payload())
        resp_wrong = await client.post(
            "/notify",
            json=sample_notify_payload(),
            headers={"X-Internal-Api-Key": "wrong-key"},
        )
        resp_partial_unauth = await client.post("/notify", json={"ticket_id": 42})

    for resp in (resp_missing, resp_wrong, resp_partial_unauth):
        assert resp.status_code == 401
        assert resp.json() == {
            "success": False,
            "error": {
                "code": "INTERNAL_KEY_INVALID",
                "message": "Неверный или отсутствующий внутренний ключ",
            },
        }
    bot.send_message.assert_not_awaited()


@pytest.mark.asyncio
async def test_notify_valid_payload_sends_message_media_and_buttons() -> None:
    bot = make_mock_bot()

    def media_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith(".jpg"):
            return httpx.Response(200, content=b"fake-jpg-bytes")
        if request.url.path.endswith(".mp4"):
            return httpx.Response(200, content=b"fake-mp4-bytes")
        return httpx.Response(404)

    media_client = httpx.AsyncClient(transport=httpx.MockTransport(media_handler))
    app = create_notify_app(bot=bot, settings=make_settings(), media_client=media_client)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://tg-bot:3001",
    ) as client:
        resp = await client.post(
            "/notify",
            json=sample_notify_payload(),
            headers={"X-Internal-Api-Key": "super-secret-internal-key"},
        )
    await media_client.aclose()

    assert resp.status_code == 200
    assert resp.json() == {
        "success": True,
        "data": {"delivered": True, "external_message_id": "98765"},
    }

    bot.send_message.assert_awaited_once()
    kwargs = bot.send_message.call_args.kwargs
    assert kwargs["chat_id"] == -1001234567890
    assert "🔴 НОВАЯ ЗАЯВКА #42" in kwargs["text"]
    assert "Аудитория: 305" in kwargs["text"]
    assert "ПК: РС-01, РС-04" in kwargs["text"]
    assert "Отправитель: Петров Иван (студент, ИС-21)" in kwargs["text"]
    assert "Описание: Не включается монитор, мышка светится" in kwargs["text"]
    assert "AI-резюме: Монитор Dell P2422H не подаёт признаков жизни..." in kwargs["text"]
    assert "Приоритет: normal" in kwargs["text"]
    assert "https://help.academy.ru/admin/tickets/42" in kwargs["text"]

    buttons = kwargs["reply_markup"].inline_keyboard[0]
    assert buttons[0].text == "🛠 Взять в работу"
    assert buttons[0].callback_data == "ticket:42:in_progress"
    assert buttons[1].text == "✅ Решено"
    assert buttons[1].callback_data == "ticket:42:resolved"

    bot.send_photo.assert_awaited_once()
    bot.send_video.assert_awaited_once()


@pytest.mark.asyncio
async def test_notify_multiple_photos_uses_media_group_and_ignores_broken_media() -> None:
    bot = make_mock_bot()
    payload = sample_notify_payload()
    payload["attachments"] = [
        {"file_url": "/uploads/1.jpg", "file_type": "image"},
        {"file_url": "/uploads/2.jpg", "file_type": "image"},
        {"file_url": "/uploads/broken.mp4", "file_type": "video"},
    ]

    def media_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith(".jpg"):
            return httpx.Response(200, content=b"jpg-bytes")
        return httpx.Response(404)

    media_client = httpx.AsyncClient(transport=httpx.MockTransport(media_handler))
    app = create_notify_app(bot=bot, settings=make_settings(), media_client=media_client)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://tg-bot:3001",
    ) as client:
        resp = await client.post(
            "/notify",
            json=payload,
            headers={"X-Internal-Api-Key": "super-secret-internal-key"},
        )
    await media_client.aclose()

    assert resp.status_code == 200
    bot.send_media_group.assert_awaited_once()
    bot.send_video.assert_not_awaited()


@pytest.mark.asyncio
async def test_notify_telegram_failure_returns_502() -> None:
    bot = make_mock_bot()
    bot.send_message.side_effect = TelegramBadRequest(method=None, message="chat not found")
    app = create_notify_app(bot=bot, settings=make_settings())

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://tg-bot:3001",
    ) as client:
        resp = await client.post(
            "/notify",
            json=sample_notify_payload(),
            headers={"X-Internal-Api-Key": "super-secret-internal-key"},
        )

    assert resp.status_code == 502
    assert resp.json()["success"] is False
    assert resp.json()["error"]["code"] == "TELEGRAM_SEND_FAILED"


@pytest.mark.asyncio
async def test_notify_localhost_upload_url_falls_back_to_api_url() -> None:
    bot = make_mock_bot()
    seen_urls: list[str] = []

    def media_handler(request: httpx.Request) -> httpx.Response:
        seen_urls.append(str(request.url))
        if request.url.host == "web":
            return httpx.Response(200, content=b"jpg-bytes")
        raise httpx.ConnectError("localhost unreachable in container", request=request)

    payload = sample_notify_payload()
    payload["attachments"] = [
        {"file_url": "http://localhost:3000/uploads/tickets/1/a.jpg", "file_type": "image"}
    ]
    media_client = httpx.AsyncClient(transport=httpx.MockTransport(media_handler))
    app = create_notify_app(bot=bot, settings=make_settings(), media_client=media_client)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://tg-bot:3001",
    ) as client:
        resp = await client.post(
            "/notify",
            json=payload,
            headers={"X-Internal-Api-Key": "super-secret-internal-key"},
        )
    await media_client.aclose()

    assert resp.status_code == 200
    assert "http://web:3000/uploads/tickets/1/a.jpg" in seen_urls
    bot.send_photo.assert_awaited_once()
