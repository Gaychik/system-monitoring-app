"""Inline callback handlers for ticket status transitions."""

from __future__ import annotations

import logging
from typing import Literal

from aiogram import F, Router
from aiogram.exceptions import TelegramAPIError
from aiogram.types import CallbackQuery, Message

from app.api_client import NextJsApiClient

logger = logging.getLogger(__name__)
router = Router(name="callbacks")

STATUS_LABELS: dict[Literal["in_progress", "resolved"], str] = {
    "in_progress": "в работе",
    "resolved": "решено",
}


async def _safe_answer_callback(
    callback: CallbackQuery,
    text: str,
    *,
    show_alert: bool = False,
) -> None:
    try:
        await callback.answer(text, show_alert=show_alert)
    except TelegramAPIError as exc:
        logger.warning("Failed to answer callback query: %s", exc)


def _parse_ticket_callback(data: str) -> tuple[int, Literal["in_progress", "resolved"]] | None:
    parts = data.split(":")
    if len(parts) != 3 or parts[0] != "ticket":
        return None
    try:
        ticket_id = int(parts[1])
    except ValueError:
        return None
    status = parts[2]
    if status not in ("in_progress", "resolved"):
        return None
    return ticket_id, status  # type: ignore[return-value]


@router.callback_query(F.data.startswith("ticket:"))
async def handle_ticket_status_callback(
    callback: CallbackQuery,
    api_client: NextJsApiClient,
) -> None:
    """Handle 'Взять в работу' and 'Решено' inline buttons under ticket notifications."""
    if not callback.data:
        return

    parsed = _parse_ticket_callback(callback.data)
    if parsed is None:
        await _safe_answer_callback(callback, "Некорректные данные кнопки.", show_alert=True)
        return

    ticket_id, target_status = parsed
    status_label = STATUS_LABELS[target_status]
    status_line = f"Статус: {status_label}"

    msg = callback.message
    current_text = ""
    if isinstance(msg, Message):
        current_text = msg.html_text or msg.text or ""
        if status_line in current_text or f"Статус: {target_status}" in current_text:
            await _safe_answer_callback(callback, "Заявка уже в этом статусе")
            return

    if callback.from_user is None:
        await _safe_answer_callback(callback, "Не удалось определить пользователя.", show_alert=True)
        return

    result = await api_client.update_ticket_status(
        ticket_id,
        target_status,
        admin_messenger_id=str(callback.from_user.id),
    )

    if result.already_in_status:
        await _safe_answer_callback(callback, "Заявка уже в этом статусе")
        return

    if not result.success:
        if result.error_code in {"INTERNAL_KEY_INVALID", "INVALID_API_KEY"}:
            logger.error(
                "Configuration error: Next.js rejected X-Internal-Api-Key on PATCH /api/internal/tickets/%d/status",
                ticket_id,
            )
            await _safe_answer_callback(
                callback,
                "Ошибка конфигурации сервера.",
                show_alert=True,
            )
            return

        await _safe_answer_callback(
            callback,
            result.error_message or "Не удалось обновить статус заявки.",
            show_alert=True,
        )
        return

    if isinstance(msg, Message):
        base_text = msg.html_text or msg.text or f"Заявка #{ticket_id}"
        if "Статус:" not in base_text:
            updated_text = f"{base_text}\n\n<b>{status_line}</b>"
        else:
            updated_text = base_text
        try:
            await msg.edit_text(
                updated_text,
                parse_mode="HTML",
                reply_markup=None,
                disable_web_page_preview=True,
            )
        except TelegramAPIError as exc:
            logger.warning(
                "Failed to edit notification message for ticket_id=%d: %s",
                ticket_id,
                exc,
            )

    await _safe_answer_callback(callback, f"Статус обновлён: {status_label}")
