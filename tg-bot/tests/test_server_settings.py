"""Server-related configuration tests for tg-bot."""

from __future__ import annotations

from app.config import Settings
from app.main import _telegram_commands, build_proxy_chain, split_proxy_urls


def make_settings(**overrides) -> Settings:
    values = dict(
        BOT_TOKEN="123456:SECRET_BOT_TOKEN",
        API_URL="http://web:3000",
        INTERNAL_API_KEY="super-secret-internal-key",
        ADMIN_CHAT_ID=-1001234567890,
        LOG_LEVEL="INFO",
    )
    values.update(overrides)
    return Settings(**values)


def test_http_bind_defaults_for_container_network() -> None:
    settings = make_settings()
    assert settings.BOT_HTTP_HOST == "0.0.0.0"
    assert settings.BOT_HTTP_PORT == 3001


def test_http_bind_can_be_overridden_from_env() -> None:
    settings = make_settings(BOT_HTTP_HOST="127.0.0.1", BOT_HTTP_PORT=3101)
    assert settings.BOT_HTTP_HOST == "127.0.0.1"
    assert settings.BOT_HTTP_PORT == 3101


def test_telegram_commands_are_plain_without_bot_suffix() -> None:
    commands = _telegram_commands()
    assert [c.command for c in commands] == ["start", "status", "help"]
    assert all("@" not in c.command for c in commands)


def test_split_proxy_urls_handles_list_and_duplicates() -> None:
    raw = "socks5://a.example:1080, socks5://b.example:1080; http://c.example:3128"
    assert split_proxy_urls(raw) == [
        "socks5://a.example:1080",
        "socks5://b.example:1080",
        "http://c.example:3128",
    ]


def test_split_proxy_urls_empty_means_direct_connection() -> None:
    assert split_proxy_urls(None) == []
    assert split_proxy_urls("  ") == []


def test_proxy_url_accepts_multiple_entries() -> None:
    settings = make_settings(
        TELEGRAM_PROXY_URL="socks5://a.example:1080,socks5://b.example:1080"
    )
    assert len(split_proxy_urls(settings.TELEGRAM_PROXY_URL)) == 2


def test_proxy_chain_starts_with_direct_when_requested() -> None:
    raw = "direct,socks5://a.example:1080,DIRECT,socks5://b.example:1080"
    assert build_proxy_chain(raw) == [
        None,
        "socks5://a.example:1080",
        "socks5://b.example:1080",
    ]


def test_proxy_chain_empty_means_direct_only() -> None:
    assert build_proxy_chain(None) == [None]
    assert build_proxy_chain("  ") == [None]


def test_proxy_chain_without_direct_uses_only_proxies() -> None:
    assert build_proxy_chain("socks5://a.example:1080") == [
        "socks5://a.example:1080"
    ]
