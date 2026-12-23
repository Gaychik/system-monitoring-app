"""Callback handler for inline ticket status buttons in Max bot."""

from __future__ import annotations

import logging
from typing import Any, Literal

from app.api_client import NextJsApiClient
from app.max_client import MaxApiError, MaxBotClient

logger = logging.getLogger(__name__)

STATUS_LABELS: dict[Literal["in_progress", "resolved"], str] = {
    "in_progress": "в работе",
    "resolved": "решено",
}


def _parse_ticket_callback(payload: str) -> tuple[int, Literal["in_progress", "resolved"]] | None:
    parts = payload.split(":")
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


async def _safe_answer(
    max_client: MaxBotClient,
    callback_id: str,
    notification: str,
) -> None:
    try:
        await max_client.answer_callback(callback_id=callback_id, notification=notification)
    except MaxApiError as exc:
        logger.warning("Failed to answer Max callback %s: %s", callback_id, exc)


async def handle_callback_update(
    update: dict[str, Any],
    max_client: MaxBotClient,
    api_client: NextJsApiClient,
) -> None:
    """Handle Max message_callback event for ticket status buttons."""
    callback = update.get("callback") or {}
    callback_id = str(callback.get("callback_id") or "")
    payload = str(callback.get("payload") or "")

    parsed = _parse_ticket_callback(payload)
    if parsed is None:
        if callback_id:
            await _safe_answer(max_client, callback_id, "Некорректные данные кнопки.")
        return

    ticket_id, target_status = parsed
    status_label = STATUS_LABELS[target_status]
    status_line = f"Статус: {status_label}"

    message = update.get("message") or {}
    body = message.get("body") or {}
    message_id = body.get("mid") or message.get("mid")
    current_text = str(body.get("text") or "")

    if status_line in current_text or f"Статус: {target_status}" in current_text:
        if callback_id:
            await _safe_answer(max_client, callback_id, "Заявка уже в этом статусе")
        return

    raw_user_id = (callback.get("user") or {}).get("user_id") or (update.get("user") or {}).get("user_id")
    if raw_user_id is None:
        if callback_id:
            await _safe_answer(max_client, callback_id, "Не удалось определить пользователя.")
        return

    result = await api_client.update_ticket_status(
        ticket_id,
        target_status,
        admin_messenger_id=str(raw_user_id),
    )

    if result.already_in_status:
        if callback_id:
            await _safe_answer(max_client, callback_id, "Заявка уже в этом статусе")
        return

    if not result.success:
        if result.error_code in {"INTERNAL_KEY_INVALID", "INVALID_API_KEY"}:
            logger.error(
                "Configuration error: Next.js rejected X-Internal-Api-Key on PATCH /api/internal/tickets/%d/status",
                ticket_id,
            )
            if callback_id:
                await _safe_answer(max_client, callback_id, "Ошибка конфигурации сервера.")
            return

        if callback_id:
            await _safe_answer(
                max_client,
                callback_id,
                result.error_message or "Не удалось обновить статус заявки.",
            )
        return

    if message_id:
        base_text = current_text or f"Заявка #{ticket_id}"
        updated_text = f"{base_text}\n\n{status_line}" if "Статус:" not in base_text else base_text
        try:
            await max_client.edit_message(
                message_id=str(message_id),
                text=updated_text,
                attachments=[],
            )
        except MaxApiError as exc:
            logger.warning("Failed to edit Max message for ticket_id=%d: %s", ticket_id, exc)

    if callback_id:
        await _safe_answer(max_client, callback_id, f"Статус обновлён: {status_label}")
