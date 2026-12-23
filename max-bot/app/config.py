"""Configuration and stdout logging setup with secret redaction for Max bot."""

from __future__ import annotations

import logging
import sys
from pathlib import Path
from typing import Iterable

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env file."""

    model_config = SettingsConfigDict(
        env_file=(".env", str(BASE_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    BOT_TOKEN: SecretStr = Field(..., description="Max bot access token")
    MAX_API_URL: str = Field(
        default="https://platform-api.max.ru",
        description="Max Bot API base URL",
    )
    API_URL: str = Field(
        default="http://web:3000",
        description="Internal Next.js API base URL",
    )
    INTERNAL_API_KEY: SecretStr = Field(
        ...,
        description="Shared secret for X-Internal-Api-Key header",
    )
    ADMIN_CHAT_ID: int = Field(
        ...,
        description="Max chat ID for sysadmin notifications",
    )
    BOT_HTTP_HOST: str = Field(
        default="0.0.0.0",
        description="Bind address for the internal FastAPI server (keep internal to the container network)",
    )
    BOT_HTTP_PORT: int = Field(
        default=3002,
        ge=1,
        le=65535,
        description="Internal FastAPI HTTP port for POST /notify",
    )
    LOG_LEVEL: str = Field(
        default="INFO",
        description="Python logging level",
    )
    AUTH_TOKEN_TTL_SECONDS: int = Field(
        default=300,
        ge=1,
        description="Auth token lifetime in seconds",
    )

    @field_validator("BOT_TOKEN", "INTERNAL_API_KEY", mode="before")
    @classmethod
    def _clean_secret(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip().strip('"').strip("'")
        return value

    @field_validator("API_URL", "MAX_API_URL")
    @classmethod
    def _strip_trailing_slash(cls, value: str) -> str:
        return value.rstrip("/")

    @field_validator("LOG_LEVEL")
    @classmethod
    def _normalize_log_level(cls, value: str) -> str:
        return value.upper()


class SecretRedactionFilter(logging.Filter):
    """Logging filter that masks sensitive secrets in log records."""

    def __init__(self, secrets: Iterable[str]) -> None:
        super().__init__()
        self._secrets = [s for s in secrets if s]

    def _redact(self, text: str) -> str:
        for secret in self._secrets:
            if secret in text:
                text = text.replace(secret, "***REDACTED***")
        return text

    def filter(self, record: logging.LogRecord) -> bool:
        if not self._secrets:
            return True

        if isinstance(record.msg, str):
            record.msg = self._redact(record.msg)
        else:
            record.msg = self._redact(str(record.msg))

        if record.args:
            if isinstance(record.args, dict):
                record.args = {
                    k: self._redact(v) if isinstance(v, str) else v
                    for k, v in record.args.items()
                }
            elif isinstance(record.args, tuple):
                record.args = tuple(
                    self._redact(arg) if isinstance(arg, str) else arg
                    for arg in record.args
                )

        if record.exc_info and record.exc_text:
            record.exc_text = self._redact(record.exc_text)

        return True


class RedactingFormatter(logging.Formatter):
    """Formatter that also redacts secrets in formatted exception tracebacks."""

    def __init__(self, fmt: str, secrets: Iterable[str]) -> None:
        super().__init__(fmt)
        self._secrets = [s for s in secrets if s]

    def format(self, record: logging.LogRecord) -> str:
        rendered = super().format(record)
        for secret in self._secrets:
            if secret in rendered:
                rendered = rendered.replace(secret, "***REDACTED***")
        return rendered


def setup_logging(level: str = "INFO", secrets: Iterable[str] = ()) -> None:
    """Configure root logger to write structured logs to stdout without leaking secrets."""
    secret_list = [s for s in secrets if s]
    numeric_level = getattr(logging, level.upper(), logging.INFO)

    handler = logging.StreamHandler(sys.stdout)
    handler.setLevel(numeric_level)
    handler.addFilter(SecretRedactionFilter(secret_list))
    handler.setFormatter(
        RedactingFormatter(
            "%(asctime)s | %(levelname)s | %(name)s | %(message)s",
            secret_list,
        )
    )

    root_logger = logging.getLogger()
    root_logger.handlers.clear()
    root_logger.setLevel(numeric_level)
    root_logger.addHandler(handler)

    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)
