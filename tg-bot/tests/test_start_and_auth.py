"""Tests for /start, 6-digit fallback, /help, /status, and API error handling."""

from __future__ import annotations

import json
import logging
import re
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from aiogram.exceptions import TelegramBadRequest
from aiogram.filters import CommandObject

from app.api_client import NextJsApiClient
from app.config import SecretRedactionFilter, Settings
from app.handlers.commands import HELP_TEXT, STATUS_HINT_TEXT, handle_help, handle_status
from app.handlers.start import (
    CODE_MESSAGE_PATTERN,
    handle_six_digit_code,
    handle_start,
    is_valid_auth_token,
    normalize_auth_payload,
)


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


def make_message(
    text: str,
    *,
    user_id: int = 9876543210123,
    username: str | None = "ivan_petrov",
    first_name: str | None = "Иван",
    last_name: str | None = "Петров",
) -> SimpleNamespace:
    return SimpleNamespace(
        text=text,
        from_user=SimpleNamespace(
            id=user_id,
            username=username,
            first_name=first_name,
            last_name=last_name,
            full_name=f"{first_name or ''} {last_name or ''}".strip(),
        ),
        answer=AsyncMock(),
    )


def test_token_validation() -> None:
    assert is_valid_auth_token("550e8400-e29b-41d4-a716-446655440000") is True
    assert is_valid_auth_token("123456") is True
    assert is_valid_auth_token("000000") is True
    assert is_valid_auth_token("12345") is False
    assert is_valid_auth_token("1234567") is False
    assert is_valid_auth_token("not-a-uuid") is False
    # UUID v1 should be rejected (only UUID v4 or 6-digit code allowed)
    assert is_valid_auth_token("550e8400-e29b-11d4-a716-446655440000") is False


def test_grouped_code_is_normalized() -> None:
    """The portal shows the code as «123 456»; the bot must accept that form."""
    assert normalize_auth_payload("123 456") == "123456"
    assert normalize_auth_payload("123\u00a0456") == "123456"
    assert normalize_auth_payload("123-456") == "123456"
    assert normalize_auth_payload(" 123456 ") == "123456"
    assert normalize_auth_payload("12345") == "12345"
    assert (
        normalize_auth_payload("550e8400-e29b-41d4-a716-446655440000")
        == "550e8400-e29b-41d4-a716-446655440000"
    )
    assert re.fullmatch(CODE_MESSAGE_PATTERN, "123 456") is not None
    assert re.fullmatch(CODE_MESSAGE_PATTERN, "123\u00a0456") is not None
    assert re.fullmatch(CODE_MESSAGE_PATTERN, "12345") is not None
    assert re.fullmatch(CODE_MESSAGE_PATTERN, "код 123456") is None
    assert re.fullmatch(CODE_MESSAGE_PATTERN, "8 800 555 35 35") is None


@pytest.mark.asyncio
async def test_start_without_token_replies_with_instruction() -> None:
    settings = make_settings()
    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        transport=httpx.MockTransport(lambda req: httpx.Response(200)),
    )
    msg = make_message("/start")
    await handle_start(msg, CommandObject(command="start", args=None), api_client, settings)
    await api_client.aclose()

    msg.answer.assert_awaited_once()
    reply = msg.answer.call_args.args[0]
    assert 'Откройте портал академии и нажмите "Войти через Telegram"' in reply


@pytest.mark.asyncio
async def test_start_with_invalid_token_format_does_not_call_api() -> None:
    called = False

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal called
        called = True
        return httpx.Response(200, json={"success": True})

    settings = make_settings()
    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        transport=httpx.MockTransport(handler),
    )
    msg = make_message("/start broken_token")
    await handle_start(msg, CommandObject(command="start", args="broken_token"), api_client, settings)
    await api_client.aclose()

    assert called is False
    msg.answer.assert_awaited_once_with(
        "Ссылка авторизации повреждена. Запросите новую на портале"
    )


@pytest.mark.asyncio
async def test_start_valid_uuid_sends_exact_contract_payload() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["api_key"] = request.headers.get("X-Internal-Api-Key")
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(200, json={"success": True, "data": {"user_id": 42}})

    settings = make_settings()
    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        transport=httpx.MockTransport(handler),
    )
    token = "550e8400-e29b-41d4-a716-446655440000"
    msg = make_message(f"/start {token}", user_id=9876543210123, username=None)
    await handle_start(msg, CommandObject(command="start", args=token), api_client, settings)
    await api_client.aclose()

    assert captured["url"] == "http://web:3000/api/auth/confirm"
    assert captured["api_key"] == "super-secret-internal-key"
    assert captured["body"] == {
        "token": token,
        "provider": "telegram",
        "messenger_user_id": "9876543210123",
        "username": None,
        "first_name": "Иван",
        "last_name": "Петров",
    }
    assert isinstance(captured["body"]["messenger_user_id"], str)
    msg.answer.assert_awaited_once_with(
        "Вы успешно авторизовались на портале академии. Вернитесь в браузер."
    )


@pytest.mark.asyncio
async def test_six_digit_fallback_calls_confirm() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(200, json={"success": True})

    settings = make_settings()
    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        transport=httpx.MockTransport(handler),
    )
    msg = make_message("482910")
    await handle_six_digit_code(msg, api_client, settings)
    await api_client.aclose()

    assert captured["body"]["token"] == "482910"
    assert captured["body"]["provider"] == "telegram"
    msg.answer.assert_awaited_once_with(
        "Вы успешно авторизовались на портале академии. Вернитесь в браузер."
    )


@pytest.mark.asyncio
async def test_grouped_six_digit_code_is_sent_normalized() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(200, json={"success": True})

    settings = make_settings()
    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        transport=httpx.MockTransport(handler),
    )
    msg = make_message("482 910")
    await handle_six_digit_code(msg, api_client, settings)
    await api_client.aclose()

    assert captured["body"]["token"] == "482910"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("code", "expected_text"),
    [
        ("TOKEN_EXPIRED", "Срок действия кода истёк (5 минут). Запросите новый код на портале."),
        ("TOKEN_INVALID", "Неверный код. Проверьте код с портала и попробуйте ещё раз."),
        ("TOKEN_ALREADY_USED", "Этот код уже был использован. Запросите новый код на портале."),
        ("PROVIDER_MISMATCH", "Этот код предназначен для другого мессенджера. Используйте нужного бота или запросите новый код на портале."),
        ("INTERNAL_KEY_INVALID", "Сервис временно недоступен."),
    ],
)
async def test_api_error_codes_mapping(code: str, expected_text: str) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            401,
            json={"success": False, "error": {"code": code, "message": "error"}},
        )

    settings = make_settings()
    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        transport=httpx.MockTransport(handler),
    )
    msg = make_message("/start 123456")
    await handle_start(msg, CommandObject(command="start", args="123456"), api_client, settings)
    await api_client.aclose()

    msg.answer.assert_awaited_once_with(expected_text)


@pytest.mark.asyncio
async def test_wrong_code_format_returns_error_without_api_call() -> None:
    api_client = NextJsApiClient(
        api_url="http://web:3000",
        internal_api_key="super-secret-internal-key",
        transport=httpx.MockTransport(lambda request: pytest.fail("API must not be called")),
    )
    settings = make_settings()
    msg = make_message("12345")
    await handle_six_digit_code(msg, api_client, settings)
    await api_client.aclose()

    msg.answer.assert_awaited_once_with(
        "Неверный код. Код должен состоять из 6 цифр. Запросите новый код на портале."
    )


@pytest.mark.asyncio
async def test_wrong_six_digit_code_returns_error_from_core() -> None:
    seen_tokens: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_tokens.append(json.loads(request.content.decode("utf-8"))["token"])
        return httpx.Response(
            400,
            json={
                "success": False,
                "error": {"code": "TOKEN_INVALID", "message": "Токен авторизации не найден."},
            },
        )

    api_client = NextJsApiClient(
        api_url="http://web:3000",
        internal_api_key="super-secret-internal-key",
        transport=httpx.MockTransport(handler),
    )
    settings = make_settings()
    msg = make_message("000000")
    await handle_six_digit_code(msg, api_client, settings)
    await api_client.aclose()

    assert seen_tokens == ["000000"]
    msg.answer.assert_awaited_once_with(
        "Неверный код. Проверьте код с портала и попробуйте ещё раз."
    )


@pytest.mark.asyncio
async def test_5xx_retries_three_times_then_returns_unavailable() -> None:
    attempts = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(503, json={"success": False})

    settings = make_settings()
    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        retry_delays=(0.0, 0.0, 0.0),
        transport=httpx.MockTransport(handler),
    )
    assert NextJsApiClient.__init__.__defaults__ is not None

    msg = make_message("/start 123456")
    await handle_start(msg, CommandObject(command="start", args="123456"), api_client, settings)
    await api_client.aclose()

    # Initial attempt + 3 retries = 4 total attempts
    assert attempts == 4
    msg.answer.assert_awaited_once_with("Сервис временно недоступен. Попробуйте позже.")


@pytest.mark.asyncio
async def test_timeout_retries_and_does_not_crash() -> None:
    attempts = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        raise httpx.ReadTimeout("timed out", request=request)

    settings = make_settings()
    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        retry_delays=(0.0, 0.0, 0.0),
        transport=httpx.MockTransport(handler),
    )
    msg = make_message("/start 123456")
    await handle_start(msg, CommandObject(command="start", args="123456"), api_client, settings)
    await api_client.aclose()

    assert attempts == 4
    msg.answer.assert_awaited_once_with("Сервис временно недоступен. Попробуйте позже.")


@pytest.mark.asyncio
async def test_help_and_status_commands() -> None:
    msg_help = make_message("/help")
    await handle_help(msg_help)
    msg_help.answer.assert_awaited_once_with(HELP_TEXT)
    assert "в профиле на портале" in HELP_TEXT

    # Upstream academy-support-web has no bot-facing account status endpoint:
    # /status only explains where to check and never calls the API.
    msg_status = make_message("/status")
    await handle_status(msg_status)
    msg_status.answer.assert_awaited_once_with(STATUS_HINT_TEXT)
    assert "в профиле на портале" in STATUS_HINT_TEXT


@pytest.mark.asyncio
async def test_telegram_api_error_on_reply_does_not_crash() -> None:
    settings = make_settings()
    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        transport=httpx.MockTransport(lambda req: httpx.Response(200, json={"success": True})),
    )
    msg = make_message("/start")
    msg.answer.side_effect = TelegramBadRequest(method=None, message="Forbidden: bot was blocked")
    await handle_start(msg, CommandObject(command="start", args=None), api_client, settings)
    await api_client.aclose()


def test_secret_redaction_filter_masks_bot_token() -> None:
    filt = SecretRedactionFilter(["123456:SECRET_BOT_TOKEN", "super-secret-internal-key"])
    record = logging.LogRecord(
        name="test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="Calling https://api.telegram.org/bot123456:SECRET_BOT_TOKEN/getUpdates with key=%s",
        args=("super-secret-internal-key",),
        exc_info=None,
    )
    filt.filter(record)
    rendered = record.msg % record.args
    assert "123456:SECRET_BOT_TOKEN" not in rendered
    assert "super-secret-internal-key" not in rendered
    assert "***REDACTED***" in rendered
