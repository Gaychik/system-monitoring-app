"""Inline keyboards for Telegram ticket notifications."""

from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup


def ticket_status_keyboard(ticket_id: int) -> InlineKeyboardMarkup:
    """Build inline keyboard with status action buttons for a ticket notification."""
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="🛠 Взять в работу",
                    callback_data=f"ticket:{ticket_id}:in_progress",
                ),
                InlineKeyboardButton(
                    text="✅ Решено",
                    callback_data=f"ticket:{ticket_id}:resolved",
                ),
            ]
        ]
    )
