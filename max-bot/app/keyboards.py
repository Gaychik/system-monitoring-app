"""Inline keyboards for Max ticket notifications."""

from __future__ import annotations

from typing import Any


def ticket_status_keyboard(ticket_id: int) -> list[dict[str, Any]]:
    """Build Max inline_keyboard attachment for ticket status updates."""
    return [
        {
            "type": "inline_keyboard",
            "payload": {
                "buttons": [
                    [
                        {
                            "type": "callback",
                            "text": "🛠 Взять в работу",
                            "payload": f"ticket:{ticket_id}:in_progress",
                        },
                        {
                            "type": "callback",
                            "text": "✅ Решено",
                            "payload": f"ticket:{ticket_id}:resolved",
                        },
                    ]
                ]
            },
        }
    ]
