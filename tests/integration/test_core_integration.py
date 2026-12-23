"""Интеграционные тесты «боты <-> реальное ядро Next.js» (сквозная проверка слияния).

В отличие от tests/contract (там ядро замокано), эти тесты ходят в НАСТОЯЩИЙ
запущенный сервер academy-support-web и проверяют реальные коды ответов,
формат JSON и доставку уведомлений в FastAPI-обработчики /notify обоих ботов.

Запуск (ядро должно быть собрано и запущено, например `npm run start`):

    set CORE_BASE_URL=http://127.0.0.1:3100
    set CORE_INTERNAL_API_KEY=<тот же INTERNAL_API_KEY, что у ядра>
    set CORE_MOCK_AUTH_ENABLED=true          # нужно только для теста уведомлений
    set CORE_E2E_TG_NOTIFY_PORT=3301         # порт из TELEGRAM_BOT_NOTIFY_URL ядра
    set CORE_E2E_MAX_NOTIFY_PORT=3302        # порт из MAX_BOT_NOTIFY_URL ядра
    cd bots && python -m pytest tests/integration -v

Без CORE_BASE_URL / CORE_INTERNAL_API_KEY тесты пропускаются (skipped), поэтому
`sh scripts/run-tests.sh` и docker-compose.test.yml продолжают работать без ядра.

ВНИМАНИЕ: тесты меняют данные ядра (создают пользователей, меняют статус
демо-заявки №2 и создают заявку). Запускайте только против локального стенда
с MOCK_AUTH_ENABLED=true и отдельным DATA_DIR, не против продакшена.
"""

from __future__ import annotations

import os
import re
import sys
import threading
import time
import uuid
from contextlib import contextmanager
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest

ROOT_DIR = Path(__file__).resolve().parents[2]
TG_BOT_DIR = ROOT_DIR / "tg-bot"
MAX_BOT_DIR = ROOT_DIR / "max-bot"

CORE_BASE_URL = os.environ.get("CORE_BASE_URL", "").strip().rstrip("/")
CORE_INTERNAL_API_KEY = os.environ.get("CORE_INTERNAL_API_KEY", "").strip()

pytestmark = pytest.mark.skipif(
    not CORE_BASE_URL or not CORE_INTERNAL_API_KEY,
    reason="CORE_BASE_URL / CORE_INTERNAL_API_KEY не заданы — интеграция с ядром пропущена",
)

# Демо-администратор из сида ядра (lib/server/db/seed.ts): роль admin, привязан к обоим мессенджерам.
SEEDED_ADMIN_IDS = {"telegram": "demo-admin-telegram", "max": "demo-admin-max"}
PROVIDERS = ("telegram", "max")


@contextmanager
def isolated_bot_modules(bot_dir: Path):
    """Временно добавляет каталог бота в sys.path и изолирует пакет `app`."""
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


def _make_api_client(bot_dir: Path, provider: str, api_key: str | None = None):
    with isolated_bot_modules(bot_dir):
        from app.api_client import NextJsApiClient

        return NextJsApiClient(
            api_url=CORE_BASE_URL,
            internal_api_key=api_key if api_key is not None else CORE_INTERNAL_API_KEY,
            provider=provider,
            retry_delays=(0.1,),
        )


async def _close(client) -> None:
    await client.aclose()


def _init_auth(provider: str) -> dict:
    response = httpx.post(
        f"{CORE_BASE_URL}/api/auth/init",
        json={"provider": provider},
        timeout=10.0,
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["success"] is True
    return body["data"]


@pytest.mark.asyncio
@pytest.mark.parametrize("provider,bot_dir", [("telegram", TG_BOT_DIR), ("max", MAX_BOT_DIR)])
async def test_bot_auth_confirm_against_real_core(provider: str, bot_dir: Path) -> None:
    """Бот подтверждает вход через реальный /api/auth/confirm, включая коды ошибок."""
    api = _make_api_client(bot_dir, provider)
    try:
        # 1. Неверный внутренний ключ -> INVALID_API_KEY (401).
        bad_key_api = _make_api_client(bot_dir, provider, api_key="wrong-internal-key-000000")
        try:
            bad = await bad_key_api.confirm_auth(
                token="00000000-0000-0000-0000-000000000000",
                messenger_user_id="1",
                username=None,
                first_name=None,
                last_name=None,
            )
        finally:
            await _close(bad_key_api)
        assert bad.success is False
        assert bad.status_code == 401
        assert bad.error_code == "INVALID_API_KEY"

        # 2. Неизвестный токен -> TOKEN_INVALID (400).
        invalid = await api.confirm_auth(
            token="00000000-0000-0000-0000-000000000000",
            messenger_user_id="1",
            username=None,
            first_name=None,
            last_name=None,
        )
        assert invalid.success is False
        assert invalid.status_code == 400
        assert invalid.error_code == "TOKEN_INVALID"

        # 3. Токен другого провайдера -> PROVIDER_MISMATCH.
        other_provider = "max" if provider == "telegram" else "telegram"
        foreign_token = _init_auth(other_provider)["token"]
        mismatch = await api.confirm_auth(
            token=foreign_token,
            messenger_user_id=SEEDED_ADMIN_IDS[provider],
            username=None,
            first_name=None,
            last_name=None,
        )
        assert mismatch.success is False
        assert mismatch.status_code == 400
        assert mismatch.error_code == "PROVIDER_MISMATCH"

        # 4. Успешное подтверждение демо-админом (привязка уже есть в сиде ядра).
        auth = _init_auth(provider)
        ok_result = await api.confirm_auth(
            token=auth["token"],
            messenger_user_id=SEEDED_ADMIN_IDS[provider],
            username="admin",
            first_name="Мария",
            last_name="Орлова",
        )
        assert ok_result.success is True, ok_result
        assert ok_result.status_code == 200
        assert ok_result.is_new_user is False

        # 5. Повторное использование того же токена -> TOKEN_ALREADY_USED.
        reused = await api.confirm_auth(
            token=auth["token"],
            messenger_user_id=SEEDED_ADMIN_IDS[provider],
            username="admin",
            first_name="Мария",
            last_name="Орлова",
        )
        assert reused.success is False
        assert reused.status_code == 400
        assert reused.error_code == "TOKEN_ALREADY_USED"

        # 6. Подтверждение по 6-значному коду (как в /start <code>) новым пользователем.
        # ID уникален для каждого запуска, чтобы тест был повторяемым на той же мок-БД.
        code_auth = _init_auth(provider)
        new_user = await api.confirm_auth(
            token=code_auth["code"],
            messenger_user_id=f"e2e-new-user-{provider}-{uuid.uuid4().hex[:12]}",
            username=f"e2e_{provider}",
            first_name="Тест",
            last_name="Интеграционный",
        )
        assert new_user.success is True, new_user
        assert new_user.is_new_user is True

        # 7. Статус входа в ядре действительно confirmed.
        status = httpx.get(
            f"{CORE_BASE_URL}/api/auth/status",
            params={"token": code_auth["token"]},
            timeout=10.0,
        )
        assert status.status_code == 200, status.text
        assert status.json()["data"]["status"] == "confirmed"
    finally:
        await _close(api)


@pytest.mark.asyncio
@pytest.mark.parametrize("provider,bot_dir", [("telegram", TG_BOT_DIR), ("max", MAX_BOT_DIR)])
async def test_bot_ticket_status_against_real_core(provider: str, bot_dir: Path) -> None:
    """Inline-кнопки бота меняют статус заявки в реальном ядре и получают его коды ошибок."""
    api = _make_api_client(bot_dir, provider)
    try:
        admin_id = SEEDED_ADMIN_IDS[provider]

        # Несуществующая заявка -> TICKET_NOT_FOUND (404).
        missing = await api.update_ticket_status(999_999, "in_progress", admin_id)
        assert missing.success is False
        assert missing.status_code == 404
        assert missing.error_code == "TICKET_NOT_FOUND"

        # Не-администратор -> NOT_AN_ADMIN (403).
        not_admin = await api.update_ticket_status(2, "in_progress", f"e2e-not-admin-{provider}")
        assert not_admin.success is False
        assert not_admin.status_code == 403
        assert not_admin.error_code == "NOT_AN_ADMIN"

        # Недопустимый статус -> VALIDATION_ERROR (400).
        bad_status = await api.update_ticket_status(2, "closed", admin_id)  # type: ignore[arg-type]
        assert bad_status.success is False
        assert bad_status.status_code == 400
        assert bad_status.error_code == "VALIDATION_ERROR"

        # Успех: демо-заявка №2 (new -> in_progress -> resolved).
        started = await api.update_ticket_status(2, "in_progress", admin_id)
        assert started.success is True, started
        assert started.status_code == 200
        resolved = await api.update_ticket_status(2, "resolved", admin_id)
        assert resolved.success is True, resolved
        assert resolved.status_code == 200

        # Сверяем, что ядро реально сохранило статус (админский список заявок).
        auth = _init_auth(provider)
        confirm = httpx.post(
            f"{CORE_BASE_URL}/api/auth/confirm",
            headers={"X-Internal-Api-Key": CORE_INTERNAL_API_KEY},
            json={
                "token": auth["token"],
                "provider": provider,
                "messenger_user_id": admin_id,
                "username": "admin",
                "first_name": "Мария",
                "last_name": "Орлова",
            },
            timeout=10.0,
        )
        assert confirm.status_code == 200, confirm.text
        session = httpx.get(
            f"{CORE_BASE_URL}/api/auth/status",
            params={"token": auth["token"]},
            timeout=10.0,
        )
        cookie_match = re.search(r"academy_session=[^;]+", session.headers.get("set-cookie", ""))
        assert cookie_match, "ядро не выдало cookie сессии"
        tickets = httpx.get(
            f"{CORE_BASE_URL}/api/tickets",
            params={"status": "resolved"},
            headers={"Cookie": cookie_match.group(0)},
            timeout=10.0,
        )
        assert tickets.status_code == 200, tickets.text
        ids = [item["id"] for item in tickets.json()["data"]["tickets"]]
        assert 2 in ids, f"заявка №2 не перешла в resolved: {ids}"
    finally:
        await _close(api)


def _start_notify_server(app, port: int):
    import uvicorn

    # Для ядра в контейнере (через host.docker.internal) задайте CORE_E2E_NOTIFY_BIND=0.0.0.0.
    bind = os.environ.get("CORE_E2E_NOTIFY_BIND", "127.0.0.1").strip() or "127.0.0.1"
    config = uvicorn.Config(app, host=bind, port=port, log_level="warning")
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.time() + 15.0
    while not server.started:
        if time.time() > deadline:
            raise RuntimeError(f"FastAPI /notify не поднялся на порту {port}")
        time.sleep(0.05)
    return server, thread


def _stop_notify_server(server, thread) -> None:
    server.should_exit = True
    thread.join(timeout=5.0)


def test_core_ticket_notification_reaches_both_bots() -> None:
    """Ядро после создания заявки шлёт payload, который принимают оба FastAPI /notify."""
    tg_port_raw = os.environ.get("CORE_E2E_TG_NOTIFY_PORT", "").strip()
    max_port_raw = os.environ.get("CORE_E2E_MAX_NOTIFY_PORT", "").strip()
    if not tg_port_raw or not max_port_raw:
        pytest.skip("CORE_E2E_TG_NOTIFY_PORT / CORE_E2E_MAX_NOTIFY_PORT не заданы")

    # --- Telegram /notify ---
    with isolated_bot_modules(TG_BOT_DIR):
        from app.config import Settings as TgSettings
        from app.notify_server import create_notify_app as create_tg_app

        tg_settings = TgSettings(
            BOT_TOKEN="123456:E2E_TOKEN",
            API_URL=CORE_BASE_URL,
            INTERNAL_API_KEY=CORE_INTERNAL_API_KEY,
            ADMIN_CHAT_ID=-1001234567890,
            BOT_HTTP_PORT=int(tg_port_raw),
        )
        tg_bot = AsyncMock()
        tg_bot.send_message = AsyncMock(return_value=SimpleNamespace(message_id=4242))
        tg_app = create_tg_app(bot=tg_bot, settings=tg_settings)

    # --- MAX /notify ---
    with isolated_bot_modules(MAX_BOT_DIR):
        from app.config import Settings as MaxSettings
        from app.notify_server import create_notify_app as create_max_app

        max_settings = MaxSettings(
            BOT_TOKEN="MAX_E2E_TOKEN",
            API_URL=CORE_BASE_URL,
            INTERNAL_API_KEY=CORE_INTERNAL_API_KEY,
            ADMIN_CHAT_ID=1001234567890,
            BOT_HTTP_PORT=int(max_port_raw),
        )
        max_client = AsyncMock()
        max_client.send_message = AsyncMock(
            return_value={"message": {"body": {"mid": "max-e2e-mid-1"}}}
        )
        max_app = create_max_app(max_client=max_client, settings=max_settings)

    tg_server, tg_thread = _start_notify_server(tg_app, int(tg_port_raw))
    max_server, max_thread = _start_notify_server(max_app, int(max_port_raw))
    try:
        # Вход в ядро через локальный мок-бот (нужен MOCK_AUTH_ENABLED=true в ядре).
        auth = _init_auth("telegram")
        confirm = httpx.post(
            f"{CORE_BASE_URL}/api/dev/auth/confirm",
            json={"token": auth["token"], "as_admin": False},
            timeout=10.0,
        )
        if confirm.status_code == 404:
            pytest.skip("MOCK_AUTH_ENABLED выключен в ядре — тест уведомлений пропущен")
        assert confirm.status_code == 200, confirm.text

        session = httpx.get(
            f"{CORE_BASE_URL}/api/auth/status",
            params={"token": auth["token"]},
            timeout=10.0,
        )
        cookie_match = re.search(r"academy_session=[^;]+", session.headers.get("set-cookie", ""))
        assert cookie_match, "ядро не выдало cookie сессии"

        description = "E2E слияния: не включается монитор, PC-03"
        created = httpx.post(
            f"{CORE_BASE_URL}/api/tickets",
            headers={"Cookie": cookie_match.group(0)},
            # files с (None, value) заставляют httpx отправить multipart/form-data без вложений
            files=[
                ("room_id", (None, "1")),
                ("workstation_ids", (None, "[3]")),
                ("description", (None, description)),
                ("priority", (None, "normal")),
                ("ai_advice_shown", (None, "false")),
            ],
            timeout=15.0,
        )
        assert created.status_code == 201, created.text
        ticket_id = created.json()["data"]["ticket"]["id"]

        deadline = time.time() + 10.0
        while time.time() < deadline:
            if tg_bot.send_message.await_count >= 1 and max_client.send_message.await_count >= 1:
                break
            time.sleep(0.1)

        assert tg_bot.send_message.await_count >= 1, "Telegram-бот не получил уведомление от ядра"
        assert max_client.send_message.await_count >= 1, "MAX-бот не получил уведомление от ядра"

        tg_kwargs = tg_bot.send_message.await_args.kwargs
        assert tg_kwargs["chat_id"] == tg_settings.ADMIN_CHAT_ID
        assert f"НОВАЯ ЗАЯВКА #{ticket_id}" in tg_kwargs["text"]
        assert description in tg_kwargs["text"]
        assert "reply_markup" in tg_kwargs

        max_kwargs = max_client.send_message.await_args.kwargs
        assert max_kwargs["chat_id"] == max_settings.ADMIN_CHAT_ID
        assert f"НОВАЯ ЗАЯВКА #{ticket_id}" in max_kwargs["text"]
        assert description in max_kwargs["text"]
        assert f"/admin?ticket={ticket_id}" in max_kwargs["text"]
        assert max_kwargs.get("attachments"), "MAX-бот не получил inline-кнопки смены статуса"
    finally:
        _stop_notify_server(tg_server, tg_thread)
        _stop_notify_server(max_server, max_thread)


@pytest.mark.asyncio
@pytest.mark.parametrize("provider,bot_dir", [("telegram", TG_BOT_DIR), ("max", MAX_BOT_DIR)])
async def test_bot_handlers_confirm_grouped_code_against_real_core(
    provider: str, bot_dir: Path
) -> None:
    """Код «123 456» с портала проходит через настоящий обработчик бота и подтверждается ядром.

    В отличие от test_bot_auth_confirm_against_real_core (там вызывается только API-клиент),
    здесь проверяется весь путь: сообщение пользователя -> фильтр/обработчик бота ->
    POST /api/auth/confirm -> статус токена в ядре.
    """
    auth = _init_auth(provider)
    code = auth["code"]
    grouped_code = f"{code[:3]} {code[:3]}"  # как ядро отображает код на экране входа
    unique = uuid.uuid4().hex[:10]
    messenger_user_id = f"e2e-handler-{provider}-{unique}"
    numeric_user_id = int(unique, 16) % 900_000_000 + 100_000_000

    api = _make_api_client(bot_dir, provider)
    try:
        if provider == "telegram":
            with isolated_bot_modules(bot_dir):
                from app.config import Settings
                from app.handlers.start import CODE_MESSAGE_PATTERN, handle_six_digit_code

                assert re.fullmatch(CODE_MESSAGE_PATTERN, grouped_code) is not None
                settings = Settings(
                    BOT_TOKEN="123456:E2E_TOKEN",
                    API_URL=CORE_BASE_URL,
                    INTERNAL_API_KEY=CORE_INTERNAL_API_KEY,
                    ADMIN_CHAT_ID=-1001234567890,
                    BOT_HTTP_PORT=3501,
                )
                message = SimpleNamespace(
                    text=grouped_code,
                    from_user=SimpleNamespace(
                        id=numeric_user_id,
                        username=f"e2e_tg_{unique}",
                        first_name="Тест",
                        last_name="Код",
                    ),
                    answer=AsyncMock(),
                )
                await handle_six_digit_code(message, api, settings)
                assert message.answer.await_count == 1
                reply_text = message.answer.await_args.args[0]
        else:
            with isolated_bot_modules(bot_dir):
                from app.config import Settings
                from app.main import dispatch_update

                settings = Settings(
                    BOT_TOKEN="MAX_E2E_TOKEN",
                    API_URL=CORE_BASE_URL,
                    INTERNAL_API_KEY=CORE_INTERNAL_API_KEY,
                    ADMIN_CHAT_ID=1001234567890,
                    BOT_HTTP_PORT=3502,
                )
                max_client = AsyncMock()
                max_client.send_message = AsyncMock(
                    return_value={"message": {"body": {"mid": "max-e2e-code-mid"}}}
                )
                await dispatch_update(
                    {
                        "update_type": "message_created",
                        "message": {
                            "recipient": {"chat_id": 555},
                            "sender": {
                                "user_id": numeric_user_id,
                                "username": f"e2e_max_{unique}",
                                "first_name": "Тест",
                                "last_name": "Код",
                            },
                            "body": {"text": grouped_code},
                        },
                    },
                    max_client,
                    api,
                    settings,
                )
                assert max_client.send_message.await_count == 1
                reply_text = max_client.send_message.await_args.kwargs["text"]

        assert "успешно авторизовались" in reply_text, reply_text

        status = httpx.get(
            f"{CORE_BASE_URL}/api/auth/status",
            params={"token": auth["token"]},
            timeout=10.0,
        )
        assert status.status_code == 200, status.text
        assert status.json()["data"]["status"] == "confirmed"
    finally:
        await _close(api)
