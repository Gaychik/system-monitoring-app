"""Handlers for /start <auth_token>, bot_started deeplink, and 6-digit code fallback."""

from __future__ import annotations

import logging
import re
import uuid
from typing import Any

from app.api_client import NextJsApiClient
from app.config import Settings
from app.max_client import MaxApiError, MaxBotClient

logger = logging.getLogger(__name__)

SIX_DIGIT_RE = re.compile(r"^\d{6}$")


def normalize_auth_payload(raw: str) -> str:
    """Normalize user input before auth: ``123 456`` / ``123-456`` -> ``123456``.

    The portal displays the one-time code grouped as ``123 456`` and users often
    send it exactly like that (or with a non-breaking space). UUID deep-link
    tokens are returned unchanged.
    """
    candidate = raw.strip().replace("\u00a0", " ")
    digits_only = re.sub(r"[\s-]", "", candidate)
    if digits_only.isdigit() and len(digits_only) == 6:
        return digits_only
    return candidate


def is_valid_auth_token(token: str) -> bool:
    """Return True if token is a valid UUID v4 or a 6-digit numeric code."""
    candidate = normalize_auth_payload(token)
    if SIX_DIGIT_RE.fullmatch(candidate):
        return True
    try:
        parsed = uuid.UUID(candidate)
    except ValueError:
        return False
    return parsed.version == 4 and str(parsed) == candidate.lower()


async def safe_reply(
    max_client: MaxBotClient,
    *,
    chat_id: int | None,
    user_id: int | None,
    text: str,
) -> None:
    """Send a reply catching MaxApiError so polling never crashes."""
    try:
        await max_client.send_message(chat_id=chat_id, user_id=user_id, text=text)
    except MaxApiError as exc:
        logger.warning("Failed to send Max reply (chat_id=%s user_id=%s): %s", chat_id, user_id, exc)


async def process_auth_token(
    *,
    token: str,
    user: dict[str, Any],
    chat_id: int | None,
    max_client: MaxBotClient,
    api_client: NextJsApiClient,
    settings: Settings,
) -> None:
    """Validate token format, call POST /api/auth/confirm, and reply to the Max user."""
    raw_user_id = user.get("user_id")
    numeric_user_id = int(raw_user_id) if raw_user_id is not None else None
    cleaned = normalize_auth_payload(token)

    if not is_valid_auth_token(cleaned):
        if cleaned.isdigit():
            await safe_reply(
                max_client,
                chat_id=chat_id,
                user_id=numeric_user_id,
                text="Неверный код. Код должен состоять из 6 цифр. Запросите новый код на портале.",
            )
        else:
            await safe_reply(
                max_client,
                chat_id=chat_id,
                user_id=numeric_user_id,
                text="Ссылка авторизации повреждена. Запросите новую на портале",
            )
        return

    is_code = bool(SIX_DIGIT_RE.fullmatch(cleaned))

    if raw_user_id is None:
        await safe_reply(
            max_client,
            chat_id=chat_id,
            user_id=None,
            text="Не удалось определить пользователя Max.",
        )
        return

    result = await api_client.confirm_auth(
        token=cleaned,
        messenger_user_id=str(raw_user_id),
        username=user.get("username"),
        first_name=user.get("first_name") or user.get("name"),
        last_name=user.get("last_name"),
    )

    if result.success:
        if result.is_new_user:
            await safe_reply(
                max_client,
                chat_id=chat_id,
                user_id=numeric_user_id,
                text="Вы успешно авторизовались на портале академии. Вернитесь в браузер и заполните профиль.",
            )
        else:
            await safe_reply(
                max_client,
                chat_id=chat_id,
                user_id=numeric_user_id,
                text="Вы успешно авторизовались на портале академии. Вернитесь в браузер.",
            )
        return

    if result.is_network_error:
        await safe_reply(
            max_client,
            chat_id=chat_id,
            user_id=numeric_user_id,
            text="Сервис временно недоступен. Попробуйте позже.",
        )
        return

    code = result.error_code
    if code == "TOKEN_EXPIRED":
        minutes = max(1, settings.AUTH_TOKEN_TTL_SECONDS // 60)
        if is_code:
            text = f"Срок действия кода истёк ({minutes} минут). Запросите новый код на портале."
        else:
            text = f"Срок действия ссылки истёк ({minutes} минут). Запросите новую на портале."
        await safe_reply(
            max_client,
            chat_id=chat_id,
            user_id=numeric_user_id,
            text=text,
        )
    elif code == "TOKEN_INVALID":
        if is_code:
            text = "Неверный код. Проверьте код с портала и попробуйте ещё раз."
        else:
            text = "Ссылка недействительна. Запросите новую на портале."
        await safe_reply(
            max_client,
            chat_id=chat_id,
            user_id=numeric_user_id,
            text=text,
        )
    elif code == "TOKEN_ALREADY_USED":
        if is_code:
            text = "Этот код уже был использован. Запросите новый код на портале."
        else:
            text = "Ссылка уже была использована. Запросите новую на портале."
        await safe_reply(
            max_client,
            chat_id=chat_id,
            user_id=numeric_user_id,
            text=text,
        )
    elif code == "PROVIDER_MISMATCH":
        if is_code:
            text = "Этот код предназначен для другого мессенджера. Используйте нужного бота или запросите новый код на портале."
        else:
            text = "Эта ссылка предназначена для другого мессенджера. Используйте нужного бота или запросите вход заново на портале."
        await safe_reply(
            max_client,
            chat_id=chat_id,
            user_id=numeric_user_id,
            text=text,
        )
    elif code in {"INTERNAL_KEY_INVALID", "INVALID_API_KEY"}:
        logger.error(
            "Configuration error: Next.js rejected X-Internal-Api-Key on /api/auth/confirm (code=%s)",
            code,
        )
        await safe_reply(
            max_client,
            chat_id=chat_id,
            user_id=numeric_user_id,
            text="Сервис временно недоступен.",
        )
    else:
        await safe_reply(
            max_client,
            chat_id=chat_id,
            user_id=numeric_user_id,
            text="Сервис временно недоступен. Попробуйте позже.",
        )


async def handle_bot_started(
    update: dict[str, Any],
    max_client: MaxBotClient,
    api_client: NextJsApiClient,
    settings: Settings,
) -> None:
    """Handle Max bot_started event (equivalent to /start [payload])."""
    user = update.get("user") or {}
    chat_id = update.get("chat_id")
    payload = str(update.get("payload") or "").strip()

    if not payload:
        await safe_reply(
            max_client,
            chat_id=chat_id,
            user_id=user.get("user_id"),
            text='Добро пожаловать! Откройте портал академии и нажмите "Войти через Max".',
        )
        return

    await process_auth_token(
        token=payload,
        user=user,
        chat_id=chat_id,
        max_client=max_client,
        api_client=api_client,
        settings=settings,
    )


async def handle_start_or_code(
    *,
    text: str,
    user: dict[str, Any],
    chat_id: int | None,
    max_client: MaxBotClient,
    api_client: NextJsApiClient,
    settings: Settings,
) -> bool:
    """Handle /start [token] command or plain 6-digit code. Returns True if handled."""
    stripped = text.strip()
    parts = stripped.split(maxsplit=1)
    first_token = parts[0] if parts else ""
    cmd = first_token.split("@", maxsplit=1)[0].lower() if first_token.startswith("/") else ""

    if cmd == "/start":
        if len(parts) == 1 or not parts[1].strip():
            await safe_reply(
                max_client,
                chat_id=chat_id,
                user_id=user.get("user_id"),
                text='Добро пожаловать! Откройте портал академии и нажмите "Войти через Max".',
            )
            return True
        await process_auth_token(
            token=parts[1].strip(),
            user=user,
            chat_id=chat_id,
            max_client=max_client,
            api_client=api_client,
            settings=settings,
        )
        return True

    if stripped.isdigit() or normalize_auth_payload(stripped).isdigit():
        await process_auth_token(
            token=stripped,
            user=user,
            chat_id=chat_id,
            max_client=max_client,
            api_client=api_client,
            settings=settings,
        )
        return True

    return False
