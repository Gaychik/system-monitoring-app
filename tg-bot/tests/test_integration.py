"""Integration tests with mocked Next.js server (httpx.MockTransport)."""

from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from aiogram.filters import CommandObject
from aiogram.types import Message

from app.api_client import NextJsApiClient
from app.config import Settings
from app.handlers.callbacks import handle_ticket_status_callback
from app.handlers.start import handle_start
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


@pytest.mark.asyncio
async def test_full_auth_and_notify_callback_lifecycle() -> None:
    """Test: deeplink -> confirm -> reply AND notify -> sendMessage -> callback -> PATCH -> edit."""
    state = {
        "tokens": {"550e8400-e29b-41d4-a716-446655440000": "pending"},
        "users": {},
        "tickets": {42: "new"},
        "patch_calls": [],
    }

    def nextjs_mock(request: httpx.Request) -> httpx.Response:
        if request.headers.get("X-Internal-Api-Key") != "super-secret-internal-key":
            return httpx.Response(
                401,
                json={
                    "success": False,
                    "error": {
                        "code": "INTERNAL_KEY_INVALID",
                        "message": "Invalid key",
                    },
                },
            )

        if request.method == "POST" and request.url.path == "/api/auth/confirm":
            body = json.loads(request.content.decode("utf-8"))
            token = body["token"]
            if state["tokens"].get(token) == "pending":
                state["tokens"][token] = "confirmed"
                state["users"][body["messenger_user_id"]] = body["username"]
                return httpx.Response(200, json={"success": True, "data": {"user_id": 1}})
            return httpx.Response(
                401,
                json={
                    "success": False,
                    "error": {"code": "TOKEN_ALREADY_USED", "message": "Used"},
                },
            )

        if request.method == "PATCH" and request.url.path == "/api/internal/tickets/42/status":
            body = json.loads(request.content.decode("utf-8"))
            assert body["provider"] == "telegram"
            if body.get("admin_messenger_id") != "999888777":
                return httpx.Response(
                    403,
                    json={
                        "success": False,
                        "error": {"code": "NOT_AN_ADMIN", "message": "Forbidden"},
                    },
                )
            new_status = body["status"]
            state["patch_calls"].append(new_status)
            if state["tickets"][42] == new_status:
                return httpx.Response(
                    409,
                    json={
                        "success": False,
                        "error": {"code": "ALREADY_IN_STATUS", "message": "Заявка уже в этом статусе"},
                    },
                )
            state["tickets"][42] = new_status
            return httpx.Response(200, json={"success": True, "data": {"status": new_status}})

        return httpx.Response(404)

    settings = make_settings()
    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        transport=httpx.MockTransport(nextjs_mock),
    )

    # 1. Deeplink /start <uuid> -> confirm -> user receives success message
    user_msg = SimpleNamespace(
        text="/start 550e8400-e29b-41d4-a716-446655440000",
        from_user=SimpleNamespace(
            id=111222333,
            username="student_01",
            first_name="Алексей",
            last_name="Смирнов",
        ),
        answer=AsyncMock(),
    )
    await handle_start(
        user_msg,
        CommandObject(command="start", args="550e8400-e29b-41d4-a716-446655440000"),
        api_client,
        settings,
    )
    user_msg.answer.assert_awaited_once_with(
        "Вы успешно авторизовались на портале академии. Вернитесь в браузер."
    )
    assert state["users"]["111222333"] == "student_01"

    # 2. Next.js calls POST /notify -> bot sends message with buttons
    bot = AsyncMock()
    sent_messages: list[dict] = []

    async def capture_send_message(**kwargs):
        sent_messages.append(kwargs)

    bot.send_message = AsyncMock(side_effect=capture_send_message)
    app = create_notify_app(bot=bot, settings=settings)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://tg-bot:3001",
    ) as client:
        notify_resp = await client.post(
            "/notify",
            headers={"X-Internal-Api-Key": "super-secret-internal-key"},
            json={
                "ticket_id": 42,
                "room_number": "305",
                "workstations": ["РС-01"],
                "author": {
                    "first_name": "Алексей",
                    "last_name": "Смирнов",
                    "role": "student",
                    "group_name": "ИС-21",
                },
                "description": "Не работает монитор",
                "ai_summary": "Нет сигнала DisplayPort",
                "priority": "normal",
                "attachments": [],
                "admin_url": "https://help.academy.ru/admin/tickets/42",
            },
        )
    assert notify_resp.status_code == 200
    assert len(sent_messages) == 1

    # 3. Admin clicks "Взять в работу" -> PATCH /api/tickets/42 -> message edited, buttons removed
    admin_msg = AsyncMock(spec=Message)
    admin_msg.html_text = sent_messages[0]["text"]
    admin_msg.text = sent_messages[0]["text"]

    async def fake_edit_text(text, **kwargs):
        admin_msg.html_text = text
        admin_msg.text = text

    admin_msg.edit_text = AsyncMock(side_effect=fake_edit_text)

    cb1 = SimpleNamespace(
        data="ticket:42:in_progress",
        from_user=SimpleNamespace(id=999888777),
        message=admin_msg,
        answer=AsyncMock(),
    )
    await handle_ticket_status_callback(cb1, api_client)

    assert state["tickets"][42] == "in_progress"
    admin_msg.edit_text.assert_awaited_once()
    assert admin_msg.edit_text.call_args.kwargs["reply_markup"] is None
    assert "Статус: в работе" in admin_msg.edit_text.call_args.args[0]
    cb1.answer.assert_awaited_once_with("Статус обновлён: в работе", show_alert=False)

    # 3b. Non-admin clicks "Решено" -> 403 NOT_AN_ADMIN alert, message unchanged
    admin_msg.edit_text.reset_mock()
    cb_non_admin = SimpleNamespace(
        data="ticket:42:resolved",
        from_user=SimpleNamespace(id=111222333),
        message=admin_msg,
        answer=AsyncMock(),
    )
    await handle_ticket_status_callback(cb_non_admin, api_client)
    cb_non_admin.answer.assert_awaited_once_with(
        "Недостаточно прав: вы не являетесь администратором.",
        show_alert=True,
    )
    admin_msg.edit_text.assert_not_awaited()

    # 4. Duplicate callback -> answerCallbackQuery("Заявка уже в этом статусе"), no edit
    admin_msg.edit_text.reset_mock()
    cb_dup = SimpleNamespace(
        data="ticket:42:in_progress",
        from_user=SimpleNamespace(id=999888777),
        message=admin_msg,
        answer=AsyncMock(),
    )
    await handle_ticket_status_callback(cb_dup, api_client)
    cb_dup.answer.assert_awaited_once_with("Заявка уже в этом статусе", show_alert=False)
    admin_msg.edit_text.assert_not_awaited()

    await api_client.aclose()
