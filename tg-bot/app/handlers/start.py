"""Handlers for /start <auth_token> and 6-digit one-time code fallback."""

from __future__ import annotations

import logging
import re
import uuid

from aiogram import F, Router
from aiogram.exceptions import TelegramAPIError
from aiogram.filters import CommandObject, CommandStart
from aiogram.types import Message

from app.api_client import NextJsApiClient
from app.config import Settings

logger = logging.getLogger(__name__)
router = Router(name="start")

SIX_DIGIT_RE = re.compile(r"^\d{6}$")
# Сообщение с кодом: чистые цифры или ровно две группы по три цифры (123 456 / 123-456 / NBSP).
CODE_MESSAGE_PATTERN = r"^\s*(?:\d+|\d{3}[\s\-\u00a0]\d{3})\s*$"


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


async def safe_reply(message: Message, text: str) -> None:
    """Send a reply catching TelegramAPIError (e.g. 429, 403 blocked) without crashing."""
    try:
        await message.answer(text)
    except TelegramAPIError as exc:
        logger.warning(
            "Failed to send Telegram reply to user_id=%s: %s",
            message.from_user.id if message.from_user else "unknown",
            exc,
        )


def _format_ttl_minutes(ttl_seconds: int) -> int:
    return max(1, ttl_seconds // 60)


async def process_auth_token(
    message: Message,
    token: str,
    api_client: NextJsApiClient,
    settings: Settings,
) -> None:
    """Validate token format, call POST /api/auth/confirm, and reply to the user."""
    cleaned = normalize_auth_payload(token)
    if not is_valid_auth_token(cleaned):
        if cleaned.isdigit():
            await safe_reply(
                message,
                "Неверный код. Код должен состоять из 6 цифр. Запросите новый код на портале.",
            )
        else:
            await safe_reply(
                message,
                "Ссылка авторизации повреждена. Запросите новую на портале",
            )
        return

    is_code = bool(SIX_DIGIT_RE.fullmatch(cleaned))
    user = message.from_user
    if user is None:
        await safe_reply(message, "Не удалось определить пользователя Telegram.")
        return

    result = await api_client.confirm_auth(
        token=cleaned,
        messenger_user_id=str(user.id),
        username=user.username,
        first_name=user.first_name,
        last_name=user.last_name,
    )

    if result.success:
        if result.is_new_user:
            await safe_reply(
                message,
                "Вы успешно авторизовались на портале академии. Вернитесь в браузер и заполните профиль.",
            )
        else:
            await safe_reply(
                message,
                "Вы успешно авторизовались на портале академии. Вернитесь в браузер.",
            )
        return

    if result.is_network_error:
        await safe_reply(
            message,
            "Сервис временно недоступен. Попробуйте позже.",
        )
        return

    code = result.error_code
    if code == "TOKEN_EXPIRED":
        minutes = _format_ttl_minutes(settings.AUTH_TOKEN_TTL_SECONDS)
        if is_code:
            await safe_reply(
                message,
                f"Срок действия кода истёк ({minutes} минут). Запросите новый код на портале.",
            )
        else:
            await safe_reply(
                message,
                f"Срок действия ссылки истёк ({minutes} минут). Запросите новую на портале.",
            )
    elif code == "TOKEN_INVALID":
        if is_code:
            await safe_reply(
                message,
                "Неверный код. Проверьте код с портала и попробуйте ещё раз.",
            )
        else:
            await safe_reply(
                message,
                "Ссылка недействительна. Запросите новую на портале.",
            )
    elif code == "TOKEN_ALREADY_USED":
        if is_code:
            await safe_reply(
                message,
                "Этот код уже был использован. Запросите новый код на портале.",
            )
        else:
            await safe_reply(
                message,
                "Ссылка уже была использована. Запросите новую на портале.",
            )
    elif code == "PROVIDER_MISMATCH":
        if is_code:
            await safe_reply(
                message,
                "Этот код предназначен для другого мессенджера. Используйте нужного бота или запросите новый код на портале.",
            )
        else:
            await safe_reply(
                message,
                "Эта ссылка предназначена для другого мессенджера. Используйте нужного бота или запросите вход заново на портале.",
            )
    elif code in {"INTERNAL_KEY_INVALID", "INVALID_API_KEY"}:
        logger.error(
            "Configuration error: Next.js rejected X-Internal-Api-Key on /api/auth/confirm (code=%s)",
            code,
        )
        await safe_reply(message, "Сервис временно недоступен.")
    else:
        logger.warning(
            "Unexpected /api/auth/confirm error: status=%s code=%s",
            result.status_code,
            code,
        )
        await safe_reply(
            message,
            "Сервис временно недоступен. Попробуйте позже.",
        )


@router.message(CommandStart())
async def handle_start(
    message: Message,
    command: CommandObject,
    api_client: NextJsApiClient,
    settings: Settings,
) -> None:
    """Handle /start and /start <auth_token> deep links."""
    args = (command.args or "").strip()
    logger.info(
        "Received /start from user_id=%s (has_args=%s)",
        message.from_user.id if message.from_user else "unknown",
        bool(args),
    )
    if not args:
        await safe_reply(
            message,
            'Добро пожаловать! Откройте портал академии и нажмите "Войти через Telegram".',
        )
        return

    await process_auth_token(message, args, api_client, settings)


@router.message(F.text.regexp(CODE_MESSAGE_PATTERN))
async def handle_six_digit_code(
    message: Message,
    api_client: NextJsApiClient,
    settings: Settings,
) -> None:
    """Fallback: treat a plain numeric message (also ``123 456``) as an auth code."""
    if not message.text:
        return
    logger.info(
        "Received numeric auth code from user_id=%s",
        message.from_user.id if message.from_user else "unknown",
    )
    await process_auth_token(message, message.text.strip(), api_client, settings)
