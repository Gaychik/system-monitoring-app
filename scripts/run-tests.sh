#!/bin/sh
# Запуск всех тестов проекта (tg-bot, max-bot, контрактные тесты).
# Используется как внутри Docker-образа (Dockerfile.test), так и на сервере напрямую.
set -eu

if [ -d /workspace ]; then
    ROOT=/workspace
else
    ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
fi

echo "=== tg-bot tests ==="
(cd "$ROOT/tg-bot" && python -m pytest tests -v)

echo "=== max-bot tests ==="
(cd "$ROOT/max-bot" && python -m pytest tests -v)

echo "=== contract tests ==="
(cd "$ROOT" && python -m pytest tests/contract -v)

echo "=== ALL TESTS PASSED ==="
