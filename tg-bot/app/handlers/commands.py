"""Handlers for /help and /status commands."""

from __future__ import annotations

from aiogram import Router
from aiogram.filters import Command
from aiogram.types import Message

from app.handlers.start import safe_reply

router = Router(name="commands")

HELP_TEXT = (
    "Справка по боту мониторинга неисправностей академии:\n\n"
    "1. Для входа на портал откройте сайт академии и нажмите «Войти через Telegram».\n"
    "2. Если диплинк не сработал, скопируйте 6-значный код с портала и отправьте его сюда.\n"
    "3. Статус входа и привязанные мессенджеры отображаются в профиле на портале "
    "(команда /status подскажет, где посмотреть).\n\n"
    "Если возникли проблемы с доступом или работой бота, обратитесь к системному администратору академии."
)

STATUS_HINT_TEXT = (
    "Статус входа и привязанные мессенджеры отображаются в профиле на портале академии. "
    'Чтобы войти, откройте портал и нажмите "Войти через Telegram".'
)


@router.message(Command("help"))
async def handle_help(message: Message) -> None:
    """Send short instructions on how to authorize and who to contact."""
    await safe_reply(message, HELP_TEXT)


@router.message(Command("status"))
async def handle_status(message: Message) -> None:
    """Explain where to check the linked account without calling unavailable APIs."""
    await safe_reply(message, STATUS_HINT_TEXT)
