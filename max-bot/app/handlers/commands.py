"""Handlers for /help and /status commands in Max bot."""

from __future__ import annotations

from typing import Any

from app.handlers.start import safe_reply
from app.max_client import MaxBotClient

HELP_TEXT = (
    "Справка по боту мониторинга неисправностей академии:\n\n"
    "1. Для входа на портал откройте сайт академии и нажмите «Войти через Max».\n"
    "2. Если диплинк не сработал, скопируйте 6-значный код с портала и отправьте его сюда.\n"
    "3. Статус входа и привязанные мессенджеры отображаются в профиле на портале "
    "(команда /status подскажет, где посмотреть).\n\n"
    "Если возникли проблемы с доступом или работой бота, обратитесь к системному администратору академии."
)

STATUS_HINT_TEXT = (
    "Статус входа и привязанные мессенджеры отображаются в профиле на портале академии. "
    'Чтобы войти, откройте портал и нажмите "Войти через Max".'
)


async def handle_help(
    *,
    user: dict[str, Any],
    chat_id: int | None,
    max_client: MaxBotClient,
) -> None:
    """Send short instructions on how to authorize and who to contact."""
    await safe_reply(
        max_client,
        chat_id=chat_id,
        user_id=user.get("user_id"),
        text=HELP_TEXT,
    )


async def handle_status(
    *,
    user: dict[str, Any],
    chat_id: int | None,
    max_client: MaxBotClient,
) -> None:
    """Explain where to check the linked account without calling unavailable APIs."""
    await safe_reply(
        max_client,
        chat_id=chat_id,
        user_id=user.get("user_id"),
        text=STATUS_HINT_TEXT,
    )
