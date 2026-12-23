"""Shared contract tests ensuring tg-bot and max-bot obey identical JSON schemas."""

from __future__ import annotations

import json
import sys
from contextlib import contextmanager
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest

ROOT_DIR = Path(__file__).resolve().parents[2]
TG_BOT_DIR = ROOT_DIR / "tg-bot"
MAX_BOT_DIR = ROOT_DIR / "max-bot"

SHARED_NOTIFY_FIXTURES = [
    {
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
    },
    {
        "ticket_id": 105,
        "room_number": "304",
        "workstations": [],
        "author": {
            "first_name": "Мария",
            "last_name": "Иванова",
            "role": "teacher",
            "group_name": None,
        },
        "description": "Не работает проектор в аудитории",
        "ai_summary": None,
        "priority": "critical",
        "attachments": [],
        "admin_url": "https://help.academy.ru/admin/tickets/105",
    },
    # Exact BotNotifyPayload emitted by academy-support-web/lib/server/notifications.ts
    {
        "ticket_id": 106,
        "room": {"id": 3, "number": "304", "floor": 3},
        "workstations": [
            {"id": 12, "label": "PC-04"},
            {"id": 13, "label": "PC-05"},
        ],
        "author": {
            "first_name": "Алексей",
            "last_name": "Смирнов",
            "role": "student",
            "group_name": "ИС-21",
            "contact_username": "alex_smirnov",
        },
        "description": "На ПК-04 не включается монитор, на ПК-05 нет интернета.",
        "attachments": [
            {
                "file_url": "http://localhost:3000/uploads/tickets/abc/photo1.jpg",
                "file_type": "image",
            }
        ],
        "admin_panel_url": "http://localhost:3000/admin?ticket=106",
        "created_at": "2026-11-29T10:15:30.000Z",
    },
]


@contextmanager
def isolated_bot_modules(bot_dir: Path):
    """Temporarily prepend bot_dir to sys.path and isolate `app` module imports."""
    saved_modules = {
        name: mod
        for name, mod in list(sys.modules.items())
        if name == "app" or name.startswith("app.")
    }
    for name in saved_modules:
        sys.modules.pop(name, None)

    sys.path.insert(0, str(bot_dir))
    try:
        yield
    finally:
        sys.path.remove(str(bot_dir))
        for name in [n for n in list(sys.modules) if n == "app" or n.startswith("app.")]:
            sys.modules.pop(name, None)
        sys.modules.update(saved_modules)


@pytest.mark.asyncio
@pytest.mark.parametrize("payload", SHARED_NOTIFY_FIXTURES)
async def test_notify_contract_identical_for_tg_and_max(payload: dict) -> None:
    """Both tg-bot and max-bot must accept the exact same /notify JSON contract and auth error."""
    # Test tg-bot
    with isolated_bot_modules(TG_BOT_DIR):
        from app.config import Settings as TgSettings
        from app.notify_server import create_notify_app as create_tg_app

        tg_settings = TgSettings(
            BOT_TOKEN="123456:TG_TOKEN",
            API_URL="http://web:3000",
            INTERNAL_API_KEY="shared-key",
            ADMIN_CHAT_ID=-1001234567890,
            BOT_HTTP_PORT=3001,
        )
        tg_bot = AsyncMock()
        tg_bot.send_message = AsyncMock(return_value=SimpleNamespace(message_id=1001))
        tg_media = httpx.AsyncClient(
            transport=httpx.MockTransport(lambda req: httpx.Response(404))
        )
        tg_app = create_tg_app(bot=tg_bot, settings=tg_settings, media_client=tg_media)

        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=tg_app),
            base_url="http://tg-bot:3001",
        ) as client:
            tg_401 = await client.post("/notify", json=payload)
            tg_200 = await client.post(
                "/notify",
                json=payload,
                headers={"X-Internal-Api-Key": "shared-key"},
            )
        await tg_media.aclose()

    # Test max-bot
    with isolated_bot_modules(MAX_BOT_DIR):
        from app.config import Settings as MaxSettings
        from app.notify_server import create_notify_app as create_max_app

        max_settings = MaxSettings(
            BOT_TOKEN="MAX_TOKEN",
            API_URL="http://web:3000",
            INTERNAL_API_KEY="shared-key",
            ADMIN_CHAT_ID=1001234567890,
            BOT_HTTP_PORT=3002,
        )
        max_client = AsyncMock()
        max_client.send_message = AsyncMock(return_value={})
        max_app = create_max_app(max_client=max_client, settings=max_settings)

        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=max_app),
            base_url="http://max-bot:3002",
        ) as client:
            max_401 = await client.post("/notify", json=payload)
            max_200 = await client.post(
                "/notify",
                json=payload,
                headers={"X-Internal-Api-Key": "shared-key"},
            )

    assert tg_401.status_code == max_401.status_code == 401
    assert tg_401.json() == max_401.json()
    assert tg_200.status_code == max_200.status_code == 200
    assert tg_200.json()["success"] is True and max_200.json()["success"] is True
    assert tg_200.json()["data"]["delivered"] is True
    assert max_200.json()["data"]["delivered"] is True


@pytest.mark.asyncio
async def test_auth_confirm_contract_identical_for_tg_and_max() -> None:
    """Both bots must emit the exact same /api/auth/confirm JSON schema (differing only in provider)."""
    sent_bodies: dict[str, dict] = {}
    expected_keys = {
        "token",
        "provider",
        "messenger_user_id",
        "username",
        "first_name",
        "last_name",
    }

    def make_transport(tag: str) -> httpx.MockTransport:
        def handler(request: httpx.Request) -> httpx.Response:
            sent_bodies[tag] = json.loads(request.content.decode("utf-8"))
            assert request.headers.get("X-Internal-Api-Key") == "shared-key"
            assert request.url.path == "/api/auth/confirm"
            return httpx.Response(200, json={"success": True})

        return httpx.MockTransport(handler)

    with isolated_bot_modules(TG_BOT_DIR):
        from app.api_client import NextJsApiClient as TgApiClient

        tg_api = TgApiClient(
            api_url="http://web:3000",
            internal_api_key="shared-key",
            provider="telegram",
            transport=make_transport("telegram"),
        )
        await tg_api.confirm_auth(
            token="550e8400-e29b-41d4-a716-446655440000",
            messenger_user_id="123456789",
            username="ivan_petrov",
            first_name="Иван",
            last_name="Петров",
        )
        await tg_api.aclose()

    with isolated_bot_modules(MAX_BOT_DIR):
        from app.api_client import NextJsApiClient as MaxApiClient

        max_api = MaxApiClient(
            api_url="http://web:3000",
            internal_api_key="shared-key",
            provider="max",
            transport=make_transport("max"),
        )
        await max_api.confirm_auth(
            token="550e8400-e29b-41d4-a716-446655440000",
            messenger_user_id="123456789",
            username="ivan_petrov",
            first_name="Иван",
            last_name="Петров",
        )
        await max_api.aclose()

    assert set(sent_bodies["telegram"].keys()) == expected_keys
    assert set(sent_bodies["max"].keys()) == expected_keys
    assert sent_bodies["telegram"]["provider"] == "telegram"
    assert sent_bodies["max"]["provider"] == "max"
    assert isinstance(sent_bodies["telegram"]["messenger_user_id"], str)
    assert isinstance(sent_bodies["max"]["messenger_user_id"], str)
    assert {k: v for k, v in sent_bodies["telegram"].items() if k != "provider"} == {
        k: v for k, v in sent_bodies["max"].items() if k != "provider"
    }


@pytest.mark.asyncio
async def test_internal_ticket_status_contract_identical_for_tg_and_max() -> None:
    """Both bots must call the exact endpoint/body/error codes of academy-support-web."""
    captured: dict[str, list[tuple[str, str, dict]]] = {}

    def make_transport(tag: str) -> httpx.MockTransport:
        captured[tag] = []

        def handler(request: httpx.Request) -> httpx.Response:
            assert request.headers.get("X-Internal-Api-Key") == "shared-key"
            body = json.loads(request.content.decode("utf-8"))
            captured[tag].append((request.method, request.url.path, body))
            ticket_id = int(request.url.path.split("/")[4])
            if ticket_id == 42:
                return httpx.Response(
                    200,
                    json={
                        "success": True,
                        "data": {
                            "ticket_id": 42,
                            "status": "resolved",
                            "room_status_color": "green",
                            "updated_at": "2026-12-14T19:40:00.000Z",
                        },
                    },
                )
            if ticket_id == 43:
                return httpx.Response(
                    401,
                    json={
                        "success": False,
                        "error": {"code": "INVALID_API_KEY", "message": "Неверный X-Internal-Api-Key."},
                    },
                )
            if ticket_id == 44:
                return httpx.Response(
                    403,
                    json={
                        "success": False,
                        "error": {"code": "NOT_AN_ADMIN", "message": "Пользователь не является администратором."},
                    },
                )
            return httpx.Response(
                404,
                json={
                    "success": False,
                    "error": {"code": "TICKET_NOT_FOUND", "message": "Заявка не найдена."},
                },
            )

        return httpx.MockTransport(handler)

    for bot_dir, tag, provider in (
        (TG_BOT_DIR, "telegram", "telegram"),
        (MAX_BOT_DIR, "max", "max"),
    ):
        with isolated_bot_modules(bot_dir):
            from app.api_client import NextJsApiClient

            api = NextJsApiClient(
                api_url="http://web:3000",
                internal_api_key="shared-key",
                provider=provider,
                transport=make_transport(tag),
            )

            ok_res = await api.update_ticket_status(42, "resolved", "999888777")
            key_res = await api.update_ticket_status(43, "in_progress", "999888777")
            admin_res = await api.update_ticket_status(44, "in_progress", "999888777")
            missing_res = await api.update_ticket_status(45, "in_progress", "999888777")
            await api.aclose()

        assert ok_res.success is True and ok_res.status_code == 200
        assert key_res.success is False and key_res.error_code == "INVALID_API_KEY"
        assert admin_res.success is False and admin_res.status_code == 403
        assert admin_res.error_code == "NOT_AN_ADMIN"
        assert missing_res.success is False and missing_res.status_code == 404
        assert missing_res.error_code == "TICKET_NOT_FOUND"

        first_method, first_path, first_body = captured[tag][0]
        assert first_method == "PATCH"
        assert first_path == "/api/internal/tickets/42/status"
        assert first_body == {
            "status": "resolved",
            "provider": provider,
            "admin_messenger_id": "999888777",
        }

    assert [call[1] for call in captured["telegram"]] == [
        "/api/internal/tickets/42/status",
        "/api/internal/tickets/43/status",
        "/api/internal/tickets/44/status",
        "/api/internal/tickets/45/status",
    ]
    assert [call[1] for call in captured["max"]] == [
        call[1] for call in captured["telegram"]
    ]
