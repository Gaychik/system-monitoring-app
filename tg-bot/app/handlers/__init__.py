"""Telegram bot update handlers."""

from app.handlers.callbacks import router as callbacks_router
from app.handlers.commands import router as commands_router
from app.handlers.start import router as start_router

__all__ = ["start_router", "commands_router", "callbacks_router"]
