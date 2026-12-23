"""Entrypoint launching Max Bot long polling and FastAPI notify server together."""

from __future__ import annotations

import asyncio
import logging
import signal
from collections.abc import Callable
from typing import Any

import uvicorn

from app.api_client import NextJsApiClient
from app.config import Settings, setup_logging
from app.handlers import (
    handle_bot_started,
    handle_callback_update,
    handle_help,
    handle_start_or_code,
    handle_status,
)
from app.max_client import MaxApiError, MaxBotClient
from app.notify_server import create_notify_app

logger = logging.getLogger(__name__)

BOT_COMMANDS: list[dict[str, str]] = [
    {"name": "start", "description": "Войти на портал академии"},
    {"name": "status", "description": "Где посмотреть статус входа"},
    {"name": "help", "description": "Справка по использованию бота"},
]


async def dispatch_update(
    update: dict[str, Any],
    max_client: MaxBotClient,
    api_client: NextJsApiClient,
    settings: Settings,
) -> None:
    """Route a single Max update to the appropriate handler."""
    update_type = update.get("update_type")
    logger.info("Received Max update: type=%s", update_type)

    if update_type == "bot_added":
        logger.info("Bot added to Max chat_id=%s", update.get("chat_id"))
        return

    if update_type == "bot_started":
        await handle_bot_started(update, max_client, api_client, settings)
        return

    if update_type == "message_callback":
        await handle_callback_update(update, max_client, api_client)
        return

    if update_type == "message_created":
        message = update.get("message") or {}
        recipient = message.get("recipient") or {}
        sender = message.get("sender") or {}
        body = message.get("body") or {}
        text = str(body.get("text") or "").strip()
        chat_id = recipient.get("chat_id")

        if not text:
            return

        first_token = text.split(maxsplit=1)[0]
        cmd = first_token.split("@", maxsplit=1)[0].lower() if first_token.startswith("/") else ""

        if cmd == "/help":
            await handle_help(user=sender, chat_id=chat_id, max_client=max_client)
            return

        if cmd == "/status":
            await handle_status(
                user=sender,
                chat_id=chat_id,
                max_client=max_client,
            )
            return

        await handle_start_or_code(
            text=text,
            user=sender,
            chat_id=chat_id,
            max_client=max_client,
            api_client=api_client,
            settings=settings,
        )


async def poll_updates(
    max_client: MaxBotClient,
    api_client: NextJsApiClient,
    settings: Settings,
    stop_event: asyncio.Event,
    shutdown: Callable[[], None] | None = None,
) -> None:
    """Continuously poll GET /updates until stop_event is set.

    Transient network errors are retried indefinitely; an invalid/revoked token
    (401/403) stops polling and requests process shutdown.
    """
    marker: int | None = None
    while not stop_event.is_set():
        try:
            data = await max_client.get_updates(marker=marker, timeout=30)
            updates = data.get("updates") or []
            if "marker" in data and data["marker"] is not None:
                marker = int(data["marker"])
            for update in updates:
                if isinstance(update, dict):
                    await dispatch_update(update, max_client, api_client, settings)
        except MaxApiError as exc:
            if exc.status_code in (401, 403):
                logger.error(
                    "Max Bot API rejected BOT_TOKEN during polling (status=%s). "
                    "Verify BOT_TOKEN in max-bot/.env.",
                    exc.status_code,
                )
                stop_event.set()
                if shutdown is not None:
                    shutdown()
                return
            logger.warning("Max polling error: %s", exc)
            await asyncio.sleep(2.0)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.exception("Unexpected error during Max update processing: %s", exc)
            await asyncio.sleep(1.0)


async def run() -> int:
    """Start Max polling and internal FastAPI server concurrently.

    Returns a process exit code (non-zero for fatal configuration errors).
    """
    settings = Settings()
    setup_logging(
        settings.LOG_LEVEL,
        secrets=[
            settings.BOT_TOKEN.get_secret_value(),
            settings.INTERNAL_API_KEY.get_secret_value(),
        ],
    )

    logger.info(
        "Starting max-bot (API_URL=%s, HTTP_PORT=%d)",
        settings.API_URL,
        settings.BOT_HTTP_PORT,
    )

    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        provider="max",
    )
    max_client = MaxBotClient(
        token=settings.BOT_TOKEN.get_secret_value(),
        base_url=settings.MAX_API_URL,
    )

    notify_app = create_notify_app(max_client=max_client, settings=settings)
    uvicorn_config = uvicorn.Config(
        app=notify_app,
        host=settings.BOT_HTTP_HOST,
        port=settings.BOT_HTTP_PORT,
        log_level=settings.LOG_LEVEL.lower(),
        access_log=False,
    )
    uvicorn_server = uvicorn.Server(uvicorn_config)

    stop_event = asyncio.Event()
    exit_code = 0
    loop = asyncio.get_running_loop()

    def _stop_http() -> None:
        uvicorn_server.should_exit = True

    def _request_shutdown() -> None:
        logger.info("Shutdown signal received, stopping max-bot...")
        stop_event.set()
        uvicorn_server.should_exit = True

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, _request_shutdown)
        except NotImplementedError:
            pass

    async def _wait_or_stop(timeout: float) -> bool:
        """Wait ``timeout`` seconds; return True early if shutdown was requested."""
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=timeout)
            return True
        except asyncio.TimeoutError:
            return False

    async def _connect_api() -> dict[str, Any] | None:
        """Fetch bot profile, retrying transient network errors with backoff."""
        nonlocal exit_code
        delay = 2.0
        while not stop_event.is_set():
            try:
                return await max_client.get_me()
            except MaxApiError as exc:
                if exc.status_code in (401, 403):
                    logger.error(
                        "Max Bot API rejected BOT_TOKEN (status=%s). "
                        "Verify BOT_TOKEN in max-bot/.env.",
                        exc.status_code,
                    )
                    exit_code = 1
                    return None
                logger.warning(
                    "Max Bot API unavailable during startup (%s); retrying in %.0fs",
                    exc,
                    delay,
                )
                if await _wait_or_stop(delay):
                    return None
                delay = min(delay * 2, 60.0)
        return None

    me = await _connect_api()
    if me is not None:
        logger.info(
            "Connected to Max Bot API as @%s (%s)",
            me.get("username") or "unknown",
            me.get("name") or "bot",
        )
        try:
            await max_client.set_commands(BOT_COMMANDS)
            logger.info("Registered Max bot slash commands (%d)", len(BOT_COMMANDS))
        except MaxApiError as exc:
            logger.warning("Could not register Max bot commands: %s", exc)
    else:
        stop_event.set()
        uvicorn_server.should_exit = True

    async def _run_http() -> None:
        try:
            await uvicorn_server.serve()
        finally:
            stop_event.set()

    try:
        if exit_code == 0 and not stop_event.is_set():
            await asyncio.gather(
                poll_updates(
                    max_client,
                    api_client,
                    settings,
                    stop_event,
                    shutdown=_stop_http,
                ),
                _run_http(),
            )
    finally:
        await api_client.aclose()
        await max_client.aclose()
        logger.info("max-bot stopped cleanly.")
    return exit_code


def main() -> None:
    """CLI entrypoint."""
    try:
        code = asyncio.run(run())
    except KeyboardInterrupt:
        code = 0
    if code:
        raise SystemExit(code)


if __name__ == "__main__":
    main()
