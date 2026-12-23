#!/bin/sh
# Подготовка и запуск ботов на Linux-сервере (нужен Docker + Docker Compose v2).
#
# Что делает:
#   1. проверяет docker / docker compose;
#   2. создаёт .env из .env.example, если их ещё нет, и выставляет права 600;
#   3. проверяет, что в .env вписаны настоящие токены (не заглушки);
#   4. собирает образы, поднимает контейнеры и ждёт healthy-статус;
#   5. с --with-tests сначала прогоняет все тесты в Docker.
#
# Использование:
#   sh scripts/install-server.sh              # запуск/обновление ботов
#   sh scripts/install-server.sh --with-tests # сначала тесты, потом запуск
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

RUN_TESTS=0
for arg in "$@"; do
    case "$arg" in
        --with-tests) RUN_TESTS=1 ;;
        -h|--help)
            sed -n '2,15p' "$0"
            exit 0
            ;;
        *)
            echo "Неизвестный аргумент: $arg" >&2
            exit 2
            ;;
    esac
done

if ! command -v docker >/dev/null 2>&1; then
    echo "Docker не установлен. Установите Docker Engine и вернитесь." >&2
    exit 1
fi
if ! docker compose version >/dev/null 2>&1; then
    echo "Не найден плагин 'docker compose' (v2)." >&2
    exit 1
fi

ensure_env() {
    name="$1"
    dir="$2"
    env_file="$ROOT/$dir/.env"
    example_file="$ROOT/$dir/.env.example"

    if [ ! -f "$env_file" ]; then
        cp "$example_file" "$env_file"
        echo "[$name] Создан $env_file из .env.example."
        echo "[$name] Впишите туда BOT_TOKEN (и INTERNAL_API_KEY/ADMIN_CHAT_ID при необходимости) и запустите скрипт снова."
        NEED_EDIT=1
    fi
    chmod 600 "$env_file"

    token=$(grep -E '^[[:space:]]*BOT_TOKEN=' "$env_file" | head -n1 | cut -d= -f2- \
        | tr -d '\r' | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")
    case "$token" in
        ""|*PASTE_*|*max_bot_access_token_here*|*ABC-DEF1234*)
            echo "[$name] В $env_file не заполнен BOT_TOKEN." >&2
            NEED_EDIT=1
            ;;
    esac
}

NEED_EDIT=0
ensure_env "tg-bot" "tg-bot"
ensure_env "max-bot" "max-bot"
if [ "$NEED_EDIT" -ne 0 ]; then
    exit 1
fi

if [ "$RUN_TESTS" -eq 1 ]; then
    echo "=== Запуск тестов в Docker ==="
    docker compose -f docker-compose.test.yml build
    docker compose -f docker-compose.test.yml run --rm tests
fi

echo "=== Сборка и запуск ботов ==="
docker compose up -d --build --remove-orphans

echo "=== Ожидание health-статуса (до 60 c) ==="
i=0
while [ "$i" -lt 30 ]; do
    unhealthy=$(docker compose ps --format '{{.Name}} {{.Health}}' 2>/dev/null | grep -v -E 'healthy' || true)
    if [ -z "$unhealthy" ]; then
        break
    fi
    sleep 2
    i=$((i + 1))
done

echo "=== Статус контейнеров ==="
docker compose ps
echo
echo "Логи: docker compose logs -f tg-bot max-bot"
echo "Остановка: docker compose down"
