"""Unit and integration tests for Max bot."""

from __future__ import annotations

import json
from unittest.mock import AsyncMock

import httpx
import pytest

from app.api_client import NextJsApiClient
from app.config import Settings
from app.main import dispatch_update
from app.max_client import MaxApiError
from app.notify_server import create_notify_app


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
async def test_max_bot_started_and_six_digit_code() -> None:
    captured_requests: list[dict] = []

    def nextjs_mock(request: httpx.Request) -> httpx.Response:
        captured_requests.append(json.loads(request.content.decode("utf-8")))
        return httpx.Response(200, json={"success": True})

    settings = make_settings()
    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        transport=httpx.MockTransport(nextjs_mock),
    )
    max_client = AsyncMock()
    max_client.send_message = AsyncMock(return_value={"message": {"body": {"mid": "m1"}}})

    await dispatch_update(
        {
            "update_type": "bot_started",
            "chat_id": 555,
            "payload": "550e8400-e29b-41d4-a716-446655440000",
            "user": {
                "user_id": 999888777,
                "username": "max_user",
                "first_name": "Иван",
                "last_name": "Петров",
            },
        },
        max_client,
        api_client,
        settings,
    )

    await dispatch_update(
        {
            "update_type": "message_created",
            "message": {
                "recipient": {"chat_id": 555},
                "sender": {
                    "user_id": 999888777,
                    "username": "max_user",
                    "first_name": "Иван",
                    "last_name": "Петров",
                },
                "body": {"text": "654321"},
            },
        },
        max_client,
        api_client,
        settings,
    )
    await api_client.aclose()

    assert len(captured_requests) == 2
    assert captured_requests[0]["provider"] == "max"
    assert captured_requests[0]["messenger_user_id"] == "999888777"
    assert isinstance(captured_requests[0]["messenger_user_id"], str)
    assert captured_requests[1]["token"] == "654321"
    assert max_client.send_message.await_count == 2


@pytest.mark.asyncio
async def test_max_grouped_six_digit_code_is_normalized() -> None:
    """The portal shows «123 456»; the Max bot must accept that form too."""
    captured: list[dict] = []

    def nextjs_mock(request: httpx.Request) -> httpx.Response:
        captured.append(json.loads(request.content.decode("utf-8")))
        return httpx.Response(200, json={"success": True})

    settings = make_settings()
    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        transport=httpx.MockTransport(nextjs_mock),
    )
    max_client = AsyncMock()
    max_client.send_message = AsyncMock(return_value={})

    await dispatch_update(
        {
            "update_type": "message_created",
            "message": {
                "recipient": {"chat_id": 555},
                "sender": {
                    "user_id": 999888777,
                    "username": "max_user",
                    "first_name": "Иван",
                    "last_name": "Петров",
                },
                "body": {"text": "654 321"},
            },
        },
        max_client,
        api_client,
        settings,
    )
    await api_client.aclose()

    assert captured and captured[0]["token"] == "654321"


@pytest.mark.asyncio
async def test_max_notify_and_callback_lifecycle() -> None:
    def nextjs_mock(request: httpx.Request) -> httpx.Response:
        if request.method == "PATCH" and request.url.path == "/api/internal/tickets/42/status":
            body = json.loads(request.content.decode("utf-8"))
            assert body["provider"] == "max"
            assert body["admin_messenger_id"] == "999888777"
            return httpx.Response(200, json={"success": True})
        return httpx.Response(404)

    settings = make_settings()
    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        transport=httpx.MockTransport(nextjs_mock),
    )
    max_client = AsyncMock()
    max_client.send_message = AsyncMock(return_value={"message": {"body": {"mid": "mid-1"}}})
    max_client.edit_message = AsyncMock(return_value={})
    max_client.answer_callback = AsyncMock(return_value={})

    app = create_notify_app(max_client=max_client, settings=settings)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://max-bot:3002",
    ) as client:
        unauth = await client.post("/notify", json={"ticket_id": 42})
        assert unauth.status_code == 401
        assert unauth.json()["error"]["code"] == "INTERNAL_KEY_INVALID"

        ok = await client.post(
            "/notify",
            headers={"X-Internal-Api-Key": "super-secret-internal-key"},
            json={
                "ticket_id": 42,
                "room_number": "305",
                "workstations": ["РС-01"],
                "author": {
                    "first_name": "Иван",
                    "last_name": "Петров",
                    "role": "student",
                    "group_name": "ИС-21",
                },
                "description": "Нет изображения",
                "ai_summary": "Проверить кабель",
                "priority": "normal",
                "attachments": [],
                "admin_url": "https://help.academy.ru/admin/tickets/42",
            },
        )
        assert ok.status_code == 200
        assert ok.json() == {
            "success": True,
            "data": {"delivered": True, "external_message_id": "mid-1"},
        }

    sent_text = max_client.send_message.call_args.kwargs["text"]
    await dispatch_update(
        {
            "update_type": "message_callback",
            "callback": {
                "callback_id": "cb-1",
                "payload": "ticket:42:resolved",
                "user": {"user_id": 999888777},
            },
            "message": {
                "body": {"mid": "mid-1", "text": sent_text},
            },
        },
        max_client,
        api_client,
        settings,
    )
    await api_client.aclose()

    max_client.edit_message.assert_awaited_once()
    assert "Статус: решено" in max_client.edit_message.call_args.kwargs["text"]
    assert max_client.edit_message.call_args.kwargs["attachments"] == []
    max_client.answer_callback.assert_awaited_once_with(
        callback_id="cb-1",
        notification="Статус обновлён: решено",
    )


@pytest.mark.asyncio
async def test_max_notify_api_failure_returns_502() -> None:
    max_client = AsyncMock()
    max_client.send_message = AsyncMock(side_effect=MaxApiError("Max down", status_code=503))
    app = create_notify_app(max_client=max_client, settings=make_settings())

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://max-bot:3002",
    ) as client:
        resp = await client.post(
            "/notify",
            headers={"X-Internal-Api-Key": "super-secret-internal-key"},
            json={
                "ticket_id": 42,
                "room_number": "305",
                "workstations": [],
                "author": {
                    "first_name": "Иван",
                    "last_name": "Петров",
                    "role": "teacher",
                    "group_name": None,
                },
                "description": "Не работает проектор",
                "ai_summary": None,
                "priority": "normal",
                "attachments": [],
                "admin_url": "https://help.academy.ru/admin/tickets/42",
            },
        )
    assert resp.status_code == 502
    assert resp.json()["error"]["code"] == "MAX_SEND_FAILED"


@pytest.mark.asyncio
async def test_max_commands_case_insensitive_mention_and_name_fallback() -> None:
    from app.handlers.commands import STATUS_HINT_TEXT

    captured: list[dict] = []
    request_paths: list[str] = []

    def nextjs_mock(request: httpx.Request) -> httpx.Response:
        request_paths.append(f"{request.method} {request.url.path}")
        if request.method == "POST" and request.url.path == "/api/auth/confirm":
            captured.append(json.loads(request.content.decode("utf-8")))
            return httpx.Response(200, json={"success": True})
        return httpx.Response(404)

    settings = make_settings()
    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        transport=httpx.MockTransport(nextjs_mock),
    )
    max_client = AsyncMock()
    max_client.send_message = AsyncMock(return_value={})

    await dispatch_update(
        {
            "update_type": "message_created",
            "message": {
                "recipient": {"chat_id": 777},
                "sender": {"user_id": 1001, "name": "Егор", "username": "egor"},
                "body": {"text": "/START@se1000006913_bot 123456"},
            },
        },
        max_client,
        api_client,
        settings,
    )
    await dispatch_update(
        {
            "update_type": "message_created",
            "message": {
                "recipient": {"chat_id": 777},
                "sender": {"user_id": 1001},
                "body": {"text": "/HELP@se1000006913_bot"},
            },
        },
        max_client,
        api_client,
        settings,
    )
    await dispatch_update(
        {
            "update_type": "message_created",
            "message": {
                "recipient": {"chat_id": 777},
                "sender": {"user_id": 1001},
                "body": {"text": "/STATUS"},
            },
        },
        max_client,
        api_client,
        settings,
    )
    await api_client.aclose()

    assert len(captured) == 1
    assert captured[0]["token"] == "123456"
    assert captured[0]["first_name"] == "Егор"
    assert request_paths == ["POST /api/auth/confirm"]
    assert max_client.send_message.await_count == 3
    assert max_client.send_message.call_args_list[2].kwargs["text"] == STATUS_HINT_TEXT


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("text", "api_code", "expected_reply", "api_called"),
    [
        (
            "12345",
            None,
            "Неверный код. Код должен состоять из 6 цифр. Запросите новый код на портале.",
            False,
        ),
        (
            "000000",
            "TOKEN_INVALID",
            "Неверный код. Проверьте код с портала и попробуйте ещё раз.",
            True,
        ),
        (
            "000000",
            "TOKEN_EXPIRED",
            "Срок действия кода истёк (5 минут). Запросите новый код на портале.",
            True,
        ),
        (
            "000000",
            "TOKEN_ALREADY_USED",
            "Этот код уже был использован. Запросите новый код на портале.",
            True,
        ),
    ],
)
async def test_max_wrong_code_returns_error(
    text: str,
    api_code: str | None,
    expected_reply: str,
    api_called: bool,
) -> None:
    calls: list[str] = []

    def nextjs_mock(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        return httpx.Response(
            400,
            json={
                "success": False,
                "error": {"code": api_code, "message": "error"},
            },
        )

    settings = make_settings()
    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        transport=httpx.MockTransport(nextjs_mock),
    )
    max_client = AsyncMock()
    max_client.send_message = AsyncMock(return_value={})

    await dispatch_update(
        {
            "update_type": "message_created",
            "message": {
                "recipient": {"chat_id": 777},
                "sender": {"user_id": 1001, "name": "Егор"},
                "body": {"text": text},
            },
        },
        max_client,
        api_client,
        settings,
    )
    await api_client.aclose()

    assert calls == (["/api/auth/confirm"] if api_called else [])
    max_client.send_message.assert_awaited_once()
    assert max_client.send_message.call_args.kwargs["text"] == expected_reply


@pytest.mark.asyncio
async def test_max_set_commands_and_bot_added() -> None:
    from app.main import BOT_COMMANDS
    from app.max_client import MaxBotClient

    calls: list[tuple[str, str, dict]] = []

    def max_mock(request: httpx.Request) -> httpx.Response:
        calls.append((request.method, request.url.path, json.loads(request.content.decode("utf-8"))))
        if request.url.path == "/me/commands":
            return httpx.Response(404)
        return httpx.Response(200, json={"commands": BOT_COMMANDS})

    client = MaxBotClient(token="max-secret-token", transport=httpx.MockTransport(max_mock))
    result = await client.set_commands(BOT_COMMANDS)
    await client.aclose()

    assert len(calls) == 2
    assert calls[0][0] == "PATCH" and calls[0][1] == "/me/commands"
    assert calls[1][0] == "PATCH" and calls[1][1] == "/me"
    assert result["commands"] == BOT_COMMANDS

    # bot_added should not crash
    api_client = NextJsApiClient(
        api_url="http://web:3000",
        internal_api_key="super-secret-internal-key",
        transport=httpx.MockTransport(lambda req: httpx.Response(200)),
    )
    max_client = AsyncMock()
    await dispatch_update(
        {"update_type": "bot_added", "chat_id": -777123},
        max_client,
        api_client,
        make_settings(),
    )
    await api_client.aclose()
