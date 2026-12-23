"""FastAPI internal HTTP server exposing POST /notify for Next.js."""

from __future__ import annotations

import hmac
import html
import logging
from pathlib import PurePosixPath
from typing import Any, Literal
from urllib.parse import urljoin, urlparse

import httpx
from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import BufferedInputFile, InputMediaPhoto
from fastapi import BackgroundTasks, FastAPI, Header, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, model_validator

from app.config import Settings
from app.keyboards import ticket_status_keyboard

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
    """Unified POST /notify payload contract for Telegram and Max bots.

    Accepts the canonical prompt contract (`room_number`, `workstations: list[str]`,
    `ai_summary`, `priority`, `admin_url`) and normalizes nested variants
    (`room.number`, `workstations[].label`, `admin_panel_url`) if provided by Next.js.
    """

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


def format_ticket_message(payload: NotifyPayload) -> str:
    """Format ticket details as an HTML-safe Telegram message."""
    workstations_text = (
        ", ".join(html.escape(ws) for ws in payload.workstations)
        if payload.workstations
        else "вся аудитория"
    )
    role_text = ROLE_LABELS.get(payload.author.role, payload.author.role)
    raw_name = f"{payload.author.last_name} {payload.author.first_name}".strip()
    if not raw_name:
        raw_name = payload.author.contact_username or "Пользователь"
    author_name = html.escape(raw_name)

    meta_parts = [html.escape(role_text)]
    if payload.author.group_name:
        meta_parts.append(html.escape(payload.author.group_name))
    if payload.author.contact_username:
        meta_parts.append(f"@{html.escape(payload.author.contact_username)}")
    author_meta = ", ".join(meta_parts)

    lines = [
        f"🔴 НОВАЯ ЗАЯВКА #{payload.ticket_id}",
        f"Аудитория: {html.escape(payload.room_number)}",
        f"ПК: {workstations_text}",
        f"Отправитель: {author_name} ({author_meta})",
        "",
        f"Описание: {html.escape(payload.description)}",
    ]

    if payload.ai_summary:
        lines.append(f"AI-резюме: {html.escape(payload.ai_summary)}")

    lines.extend(
        [
            "",
            f"Приоритет: {html.escape(payload.priority)}",
            f'<a href="{html.escape(payload.admin_url, quote=True)}">Открыть в админ-панели</a>',
        ]
    )
    return "\n".join(lines)


def _resolve_media_url(file_url: str, api_url: str) -> str:
    parsed = urlparse(file_url)
    if parsed.scheme in ("http", "https"):
        return file_url
    return urljoin(api_url.rstrip("/") + "/", file_url.lstrip("/"))


def _extract_filename(file_url: str, fallback: str) -> str:
    path = urlparse(file_url).path
    name = PurePosixPath(path).name
    return name or fallback


async def _fetch_media_bytes(
    client: httpx.AsyncClient,
    file_url: str,
    api_url: str,
) -> bytes | None:
    resolved_url = _resolve_media_url(file_url, api_url)
    candidate_urls = [resolved_url]

    parsed = urlparse(file_url)
    if parsed.scheme in ("http", "https") and parsed.path.startswith("/uploads/"):
        internal_url = urljoin(api_url.rstrip("/") + "/", parsed.path.lstrip("/"))
        if internal_url not in candidate_urls:
            candidate_urls.append(internal_url)

    for url in candidate_urls:
        try:
            resp = await client.get(url)
            if resp.status_code == 200 and resp.content:
                return resp.content
            logger.warning(
                "Media attachment unavailable (%s): status=%s",
                url,
                resp.status_code,
            )
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            logger.warning("Failed to download media %s: %s", url, exc)
    return None


async def _send_attachments(
    bot: Bot,
    chat_id: int,
    attachments: list[AttachmentPayload],
    api_url: str,
    media_client: httpx.AsyncClient,
    ticket_id: int,
) -> None:
    """Send up to 5 images (sendPhoto/sendMediaGroup) and up to 1 video (sendVideo)."""
    images = [a for a in attachments if a.file_type == "image"][:5]
    videos = [a for a in attachments if a.file_type == "video"][:1]

    downloaded_images: list[tuple[str, bytes]] = []
    for idx, img in enumerate(images, start=1):
        content = await _fetch_media_bytes(media_client, img.file_url, api_url)
        if content is not None:
            downloaded_images.append(
                (_extract_filename(img.file_url, f"ticket_{ticket_id}_photo_{idx}.jpg"), content)
            )

    if len(downloaded_images) == 1:
        filename, content = downloaded_images[0]
        try:
            await bot.send_photo(
                chat_id=chat_id,
                photo=BufferedInputFile(content, filename=filename),
                caption=f"Фото к заявке #{ticket_id}",
            )
        except TelegramAPIError as exc:
            logger.warning("Failed to send photo for ticket #%d: %s", ticket_id, exc)
    elif len(downloaded_images) > 1:
        media_group = [
            InputMediaPhoto(
                media=BufferedInputFile(content, filename=filename),
                caption=f"Фото к заявке #{ticket_id}" if idx == 0 else None,
            )
            for idx, (filename, content) in enumerate(downloaded_images)
        ]
        try:
            await bot.send_media_group(chat_id=chat_id, media=media_group)
        except TelegramAPIError as exc:
            logger.warning("Failed to send media group for ticket #%d: %s", ticket_id, exc)

    for video in videos:
        content = await _fetch_media_bytes(media_client, video.file_url, api_url)
        if content is None:
            continue
        filename = _extract_filename(video.file_url, f"ticket_{ticket_id}_video.mp4")
        try:
            await bot.send_video(
                chat_id=chat_id,
                video=BufferedInputFile(content, filename=filename),
                caption=f"Видео к заявке #{ticket_id}",
            )
        except TelegramAPIError as exc:
            logger.warning("Failed to send video for ticket #%d: %s", ticket_id, exc)


async def _deliver_attachments_background(
    bot: Bot,
    chat_id: int,
    attachments: list[AttachmentPayload],
    api_url: str,
    media_client: httpx.AsyncClient | None,
    ticket_id: int,
) -> None:
    if media_client is not None:
        await _send_attachments(
            bot=bot,
            chat_id=chat_id,
            attachments=attachments,
            api_url=api_url,
            media_client=media_client,
            ticket_id=ticket_id,
        )
    else:
        async with httpx.AsyncClient(timeout=httpx.Timeout(5.0)) as client:
            await _send_attachments(
                bot=bot,
                chat_id=chat_id,
                attachments=attachments,
                api_url=api_url,
                media_client=client,
                ticket_id=ticket_id,
            )


def create_notify_app(
    bot: Bot,
    settings: Settings,
    media_client: httpx.AsyncClient | None = None,
) -> FastAPI:
    """Create the internal FastAPI app handling POST /notify."""
    app = FastAPI(title="Academy TG Bot Internal Notify Server", docs_url=None, redoc_url=None)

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
        background_tasks: BackgroundTasks,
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

        text = format_ticket_message(payload)
        keyboard = ticket_status_keyboard(payload.ticket_id)

        try:
            sent_message = await bot.send_message(
                chat_id=settings.ADMIN_CHAT_ID,
                text=text,
                parse_mode="HTML",
                reply_markup=keyboard,
                disable_web_page_preview=True,
            )
        except TelegramAPIError as exc:
            logger.error(
                "Telegram API error while sending ticket #%d notification: %s",
                payload.ticket_id,
                exc,
            )
            return _error_response(
                502,
                "TELEGRAM_SEND_FAILED",
                "Не удалось отправить уведомление в Telegram",
            )

        if payload.attachments:
            background_tasks.add_task(
                _deliver_attachments_background,
                bot=bot,
                chat_id=settings.ADMIN_CHAT_ID,
                attachments=payload.attachments,
                api_url=settings.API_URL,
                media_client=media_client,
                ticket_id=payload.ticket_id,
            )

        external_message_id = (
            str(sent_message.message_id)
            if sent_message is not None and getattr(sent_message, "message_id", None) is not None
            else ""
        )
        logger.info("Ticket #%d notification delivered to ADMIN_CHAT_ID", payload.ticket_id)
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
