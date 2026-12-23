"""Entrypoint launching aiogram long polling and FastAPI notify server together."""

from __future__ import annotations

import asyncio
import logging
import re
import signal

import uvicorn
from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.client.session.aiohttp import AiohttpSession
from aiogram.enums import ParseMode
from aiogram.exceptions import TelegramAPIError, TelegramUnauthorizedError
from aiogram.types import BotCommand

from app.api_client import NextJsApiClient
from app.config import Settings, setup_logging
from app.handlers import callbacks_router, commands_router, start_router
from app.notify_server import create_notify_app

logger = logging.getLogger(__name__)

POLLING_RETRY_INITIAL_SECONDS = 5.0
POLLING_RETRY_MAX_SECONDS = 60.0

# Exit code telling main() to try the next proxy from TELEGRAM_PROXY_URL list
PROXY_ROTATE_EXIT_CODE = 2
PROXY_FAILURE_THRESHOLD = 2
PROXY_STARTUP_REQUEST_TIMEOUT_SECONDS = 10
PROXY_WATCHDOG_INTERVAL_SECONDS = 60.0
PROXY_WATCHDOG_REQUEST_TIMEOUT_SECONDS = 15


def split_proxy_urls(raw: str | None) -> list[str]:
    """Split TELEGRAM_PROXY_URL value (comma/semicolon/space separated) into a list."""
    parts = [part.strip() for part in re.split(r"[\s,;]+", raw or "") if part.strip()]
    return list(dict.fromkeys(parts))


def build_proxy_chain(raw: str | None) -> list[str | None]:
    """Build ordered connection routes; ``direct`` means no proxy.

    ``direct``/``none`` entries are normalised to ``None`` (direct connection
    through the host network/VPN). An empty setting also means direct.
    """
    items = split_proxy_urls(raw)
    if not items:
        return [None]
    chain: list[str | None] = []
    for item in items:
        route = None if item.lower() in {"direct", "none"} else item
        if route not in chain:
            chain.append(route)
    return chain


def _telegram_commands() -> list[BotCommand]:
    return [
        BotCommand(command="start", description="Войти на портал академии"),
        BotCommand(command="status", description="Где посмотреть статус входа"),
        BotCommand(command="help", description="Справка по использованию бота"),
    ]


def build_dispatcher(api_client: NextJsApiClient, settings: Settings) -> Dispatcher:
    """Create and configure aiogram Dispatcher with routers and dependencies."""
    dp = Dispatcher()
    dp["api_client"] = api_client
    dp["settings"] = settings
    dp.include_router(start_router)
    dp.include_router(commands_router)
    dp.include_router(callbacks_router)
    return dp


async def run(proxy_url: str | None = None, rotate_on_failure: bool = False) -> int:
    """Start Telegram polling and the internal FastAPI server concurrently.

    Temporary network/API errors are retried with exponential backoff so the bot
    survives restarts of the network or Telegram API on a long-running server.
    If ``rotate_on_failure`` is True and the configured proxy stops working, the
    function returns ``PROXY_ROTATE_EXIT_CODE`` so main() can switch to the next
    proxy from the ``TELEGRAM_PROXY_URL`` list.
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
        "Starting tg-bot (API_URL=%s, HTTP_PORT=%d)",
        settings.API_URL,
        settings.BOT_HTTP_PORT,
    )

    api_client = NextJsApiClient(
        api_url=settings.API_URL,
        internal_api_key=settings.INTERNAL_API_KEY.get_secret_value(),
        provider="telegram",
    )
    effective_proxy = proxy_url
    if effective_proxy:
        logger.info("Telegram Bot API will be accessed via configured proxy")
        bot_session = AiohttpSession(proxy=effective_proxy)
        bot = Bot(
            token=settings.BOT_TOKEN.get_secret_value(),
            session=bot_session,
            default=DefaultBotProperties(parse_mode=ParseMode.HTML),
        )
    else:
        logger.info("Telegram Bot API will be accessed directly (no proxy)")
        bot = Bot(
            token=settings.BOT_TOKEN.get_secret_value(),
            default=DefaultBotProperties(parse_mode=ParseMode.HTML),
        )
    dp = build_dispatcher(api_client=api_client, settings=settings)

    notify_app = create_notify_app(bot=bot, settings=settings)
    uvicorn_config = uvicorn.Config(
        app=notify_app,
        host=settings.BOT_HTTP_HOST,
        port=settings.BOT_HTTP_PORT,
        log_level=settings.LOG_LEVEL.lower(),
        access_log=False,
    )
    uvicorn_server = uvicorn.Server(uvicorn_config)

    loop = asyncio.get_running_loop()
    shutdown_event = asyncio.Event()
    exit_code = 0

    def _trigger_shutdown() -> None:
        shutdown_event.set()
        uvicorn_server.should_exit = True

        async def _stop_polling_safe() -> None:
            try:
                await dp.stop_polling()
            except RuntimeError:
                pass

        asyncio.create_task(_stop_polling_safe())

    def _request_shutdown() -> None:
        logger.info("Shutdown signal received, stopping tg-bot...")
        _trigger_shutdown()

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, _request_shutdown)
        except NotImplementedError:
            # Windows event loops do not support add_signal_handler
            pass

    async def _sleep_or_shutdown(timeout: float) -> bool:
        """Wait ``timeout`` seconds; return True early if shutdown was requested."""
        try:
            await asyncio.wait_for(shutdown_event.wait(), timeout=timeout)
            return True
        except asyncio.TimeoutError:
            return False

    def _log_unauthorized() -> None:
        logger.error(
            "Telegram rejected BOT_TOKEN (401 Unauthorized). "
            "Verify or regenerate BOT_TOKEN in @BotFather and update tg-bot/.env."
        )

    request_timeout = (
        PROXY_STARTUP_REQUEST_TIMEOUT_SECONDS if rotate_on_failure else None
    )

    async def _setup_bot() -> str:
        """Delete webhook and register commands, retrying transient network errors.

        Returns ``"ok"``, ``"fatal"`` (invalid token) or ``"rotate"`` (proxy is
        dead and another one from the list should be tried).
        """
        delay = 1.0
        failures = 0
        while not shutdown_event.is_set():
            try:
                await bot.delete_webhook(
                    drop_pending_updates=False,
                    request_timeout=request_timeout,
                )
            except TelegramUnauthorizedError:
                _log_unauthorized()
                return "fatal"
            except (TelegramAPIError, asyncio.TimeoutError) as exc:
                failures += 1
                if rotate_on_failure and failures >= PROXY_FAILURE_THRESHOLD:
                    logger.warning(
                        "Telegram API is unreachable through the current proxy (%d attempts): %s",
                        failures,
                        exc,
                    )
                    return "rotate"
                logger.warning(
                    "Telegram API unavailable during startup (%s); retrying in %.0fs",
                    exc,
                    delay,
                )
                if await _sleep_or_shutdown(delay):
                    return "shutdown"
                delay = min(delay * 2, POLLING_RETRY_MAX_SECONDS)
                continue

            try:
                await bot.set_my_commands(
                    _telegram_commands(),
                    request_timeout=request_timeout,
                )
            except TelegramUnauthorizedError:
                _log_unauthorized()
                return "fatal"
            except (TelegramAPIError, asyncio.TimeoutError) as exc:
                logger.warning("Could not register Telegram bot commands: %s", exc)
            return "ok"
        return "shutdown"

    async def _run_polling() -> None:
        nonlocal exit_code
        setup_result = await _setup_bot()
        if setup_result != "ok":
            if setup_result == "rotate":
                exit_code = PROXY_ROTATE_EXIT_CODE
            elif setup_result == "fatal":
                exit_code = 1
            _trigger_shutdown()
            return

        delay = POLLING_RETRY_INITIAL_SECONDS
        failures = 0
        while not shutdown_event.is_set():
            try:
                await dp.start_polling(bot, handle_signals=False)
                return
            except TelegramUnauthorizedError:
                _log_unauthorized()
                exit_code = 1
                _trigger_shutdown()
                return
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                failures += 1
                if rotate_on_failure and failures >= PROXY_FAILURE_THRESHOLD:
                    logger.warning(
                        "Telegram polling failed through the current proxy (%d attempts): %s",
                        failures,
                        exc,
                    )
                    exit_code = PROXY_ROTATE_EXIT_CODE
                    _trigger_shutdown()
                    return
                logger.warning(
                    "Telegram polling terminated unexpectedly (%s); restarting in %.0fs",
                    exc,
                    delay,
                )
                if await _sleep_or_shutdown(delay):
                    return
                delay = min(delay * 2, POLLING_RETRY_MAX_SECONDS)

    async def _proxy_watchdog() -> None:
        """Periodically check Telegram API via the active proxy and request rotation if it dies."""
        nonlocal exit_code
        if not rotate_on_failure:
            return
        failures = 0
        while not shutdown_event.is_set():
            if await _sleep_or_shutdown(PROXY_WATCHDOG_INTERVAL_SECONDS):
                return
            try:
                await bot.get_me(
                    request_timeout=PROXY_WATCHDOG_REQUEST_TIMEOUT_SECONDS
                )
                failures = 0
            except TelegramUnauthorizedError:
                _log_unauthorized()
                exit_code = 1
                _trigger_shutdown()
                return
            except (TelegramAPIError, asyncio.TimeoutError) as exc:
                failures += 1
                logger.warning(
                    "Telegram health check failed via current proxy (%d/%d): %s",
                    failures,
                    PROXY_FAILURE_THRESHOLD,
                    exc,
                )
                if failures >= PROXY_FAILURE_THRESHOLD:
                    logger.warning(
                        "Telegram API is unreachable through the current proxy; switching to next proxy"
                    )
                    exit_code = PROXY_ROTATE_EXIT_CODE
                    _trigger_shutdown()
                    return

    async def _run_http() -> None:
        try:
            await uvicorn_server.serve()
        finally:
            shutdown_event.set()
            try:
                await dp.stop_polling()
            except RuntimeError:
                pass

    try:
        await asyncio.gather(_run_polling(), _run_http(), _proxy_watchdog())
    finally:
        await api_client.aclose()
        await bot.session.close()
        logger.info("tg-bot stopped cleanly.")
    return exit_code


def main() -> None:
    """CLI entrypoint. Rotates through proxies from TELEGRAM_PROXY_URL if configured."""
    try:
        raw_proxies = Settings().TELEGRAM_PROXY_URL
    except Exception:
        raw_proxies = None
    proxies = build_proxy_chain(raw_proxies)
    rotate = len(proxies) > 1
    index = 0
    try:
        while True:
            proxy = proxies[index % len(proxies)]
            code = asyncio.run(
                run(proxy_url=proxy, rotate_on_failure=rotate)
            )
            if code == PROXY_ROTATE_EXIT_CODE and rotate:
                logger.warning(
                    "Switching to next Telegram proxy (%d/%d)",
                    (index + 1) % len(proxies) + 1,
                    len(proxies),
                )
                index += 1
                continue
            if code:
                raise SystemExit(code)
            return
    except KeyboardInterrupt:
        return


if __name__ == "__main__":
    main()
