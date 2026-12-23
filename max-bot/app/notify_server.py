"""FastAPI internal HTTP server exposing POST /notify for Max bot."""

from __future__ import annotations

import hmac
import logging
from typing import Any, Literal
from urllib.parse import urljoin, urlparse

from fastapi import FastAPI, Header, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, model_validator

from app.config import Settings
from app.keyboards import ticket_status_keyboard
from app.max_client import MaxApiError, MaxBotClient

logger = logging.getLogger(__name__)

ROLE_LABELS: dict[str, str] = {
    "student": "студент",
    "teacher": "преподаватель",
    "admin": "администратор",
}


class AuthorPayload(BaseModel):
    """Ticket author information."""

    first_name: str
    last_name: str
    role: str
    group_name: str | None = None
    contact_username: str | None = None


class AttachmentPayload(BaseModel):
    """Media attachment attached to a ticket."""

    file_url: str
    file_type: Literal["image", "video"]


class NotifyPayload(BaseModel):
    """Unified POST /notify payload contract matching tg-bot identically."""

    ticket_id: int
    room_number: str
    workstations: list[str] = Field(default_factory=list)
    author: AuthorPayload
    description: str
    ai_summary: str | None = None
    priority: str = "normal"
    attachments: list[AttachmentPayload] = Field(default_factory=list)
    admin_url: str
    created_at: str | None = None

    @model_validator(mode="before")
    @classmethod
    def _normalize_variants(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data

        normalized = dict(data)

        if "room_number" not in normalized and isinstance(normalized.get("room"), dict):
            room_num = normalized["room"].get("number")
            if room_num is not None:
                normalized["room_number"] = str(room_num)

        if "admin_url" not in normalized and "admin_panel_url" in normalized:
            normalized["admin_url"] = normalized["admin_panel_url"]

        ws = normalized.get("workstations")
        if isinstance(ws, list):
            ws_labels: list[str] = []
            for item in ws:
                if isinstance(item, dict) and "label" in item:
                    ws_labels.append(str(item["label"]))
                else:
                    ws_labels.append(str(item))
            normalized["workstations"] = ws_labels

        return normalized


def _error_response(status_code: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={
            "success": False,
            "error": {
                "code": code,
                "message": message,
            },
        },
    )


def _resolve_media_url(file_url: str, api_url: str) -> str:
    parsed = urlparse(file_url)
    if parsed.scheme in ("http", "https"):
        return file_url
    return urljoin(api_url.rstrip("/") + "/", file_url.lstrip("/"))


def format_ticket_message(payload: NotifyPayload, api_url: str) -> str:
    """Format ticket details as structured plain/markdown Max message."""
    workstations_text = ", ".join(payload.workstations) if payload.workstations else "вся аудитория"
    role_text = ROLE_LABELS.get(payload.author.role, payload.author.role)
    author_name = f"{payload.author.last_name} {payload.author.first_name}".strip()
    if not author_name:
        author_name = payload.author.contact_username or "Пользователь"

    meta_parts = [role_text]
    if payload.author.group_name:
        meta_parts.append(payload.author.group_name)
    if payload.author.contact_username:
        meta_parts.append(f"@{payload.author.contact_username}")
    author_meta = ", ".join(meta_parts)

    lines = [
        f"🔴 НОВАЯ ЗАЯВКА #{payload.ticket_id}",
        f"Аудитория: {payload.room_number}",
        f"ПК: {workstations_text}",
        f"Отправитель: {author_name} ({author_meta})",
        "",
        f"Описание: {payload.description}",
    ]

    if payload.ai_summary:
        lines.append(f"AI-резюме: {payload.ai_summary}")

    images = [a for a in payload.attachments if a.file_type == "image"][:5]
    videos = [a for a in payload.attachments if a.file_type == "video"][:1]
    if images or videos:
        lines.append("")
        lines.append("Вложения:")
        for img in images:
            lines.append(f"📷 Фото: {_resolve_media_url(img.file_url, api_url)}")
        for vid in videos:
            lines.append(f"🎬 Видео: {_resolve_media_url(vid.file_url, api_url)}")

    lines.extend(
        [
            "",
            f"Приоритет: {payload.priority}",
            f"Открыть в админ-панели: {payload.admin_url}",
        ]
    )
    return "\n".join(lines)


def create_notify_app(max_client: MaxBotClient, settings: Settings) -> FastAPI:
    """Create the internal FastAPI app handling POST /notify."""
    app = FastAPI(title="Academy Max Bot Internal Notify Server", docs_url=None, redoc_url=None)

    @app.middleware("http")
    async def verify_internal_api_key_middleware(request: Request, call_next):
        if request.url.path == "/notify":
            expected_key = settings.INTERNAL_API_KEY.get_secret_value()
            provided_key = request.headers.get("X-Internal-Api-Key")
            if not provided_key or not hmac.compare_digest(provided_key, expected_key):
                logger.warning(
                    "Unauthorized POST /notify request: invalid or missing X-Internal-Api-Key"
                )
                return _error_response(
                    401,
                    "INTERNAL_KEY_INVALID",
                    "Неверный или отсутствующий внутренний ключ",
                )
        return await call_next(request)

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        return _error_response(
            422,
            "VALIDATION_ERROR",
            f"Некорректный формат данных: {exc.errors()[0].get('msg', 'invalid payload')}",
        )

    @app.get("/health")
    async def healthcheck() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/notify")
    async def notify_admin(
        payload: NotifyPayload,
        x_internal_api_key: str | None = Header(default=None, alias="X-Internal-Api-Key"),
    ) -> JSONResponse:
        expected_key = settings.INTERNAL_API_KEY.get_secret_value()
        if not x_internal_api_key or not hmac.compare_digest(x_internal_api_key, expected_key):
            logger.warning("Unauthorized POST /notify request: invalid or missing X-Internal-Api-Key")
            return _error_response(
                401,
                "INTERNAL_KEY_INVALID",
                "Неверный или отсутствующий внутренний ключ",
            )

        text = format_ticket_message(payload, settings.API_URL)
        attachments = ticket_status_keyboard(payload.ticket_id)

        try:
            response_data = await max_client.send_message(
                chat_id=settings.ADMIN_CHAT_ID,
                text=text,
                attachments=attachments,
            )
        except MaxApiError as exc:
            logger.error(
                "Max API error while sending ticket #%d notification: %s",
                payload.ticket_id,
                exc,
            )
            return _error_response(
                502,
                "MAX_SEND_FAILED",
                "Не удалось отправить уведомление в Max",
            )

        msg_body = (
            (response_data.get("message") or {}).get("body") or {}
            if isinstance(response_data, dict)
            else {}
        )
        external_message_id = str(msg_body.get("mid") or "")
        logger.info("Ticket #%d notification delivered to Max ADMIN_CHAT_ID", payload.ticket_id)
        return JSONResponse(
            status_code=200,
            content={
                "success": True,
                "data": {
                    "delivered": True,
                    "external_message_id": external_message_id,
                },
            },
        )

    return app
