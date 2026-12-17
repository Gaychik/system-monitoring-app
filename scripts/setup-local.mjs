#!/usr/bin/env node
/**
 * Создаёт .env.local для локальной разработки:
 * случайные INTERNAL_API_KEY и JWT_SECRET, включённый мок-бот.
 * Секреты не печатаются в консоль и не попадают в git.
 */

import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";

const target = path.resolve(process.cwd(), ".env.local");

if (existsSync(target)) {
  console.error(
    ".env.local уже существует. Скрипт не перезаписывает файл с вашими настройками.",
  );
  process.exit(1);
}

const internalKey = randomBytes(32).toString("hex");
const jwtSecret = randomBytes(48).toString("hex");

const content = `# Создано командой npm run setup:local.
# Файл предназначен только для локальной разработки и не коммитится.
APP_URL=http://localhost:3000
API_URL=http://localhost:3000
SESSION_COOKIE_SECURE=false
INTERNAL_API_KEY=${internalKey}
JWT_SECRET=${jwtSecret}
SESSION_TTL_DAYS=7
TELEGRAM_DEEPLINK_TEMPLATE=
MAX_DEEPLINK_TEMPLATE=
TELEGRAM_BOT_NOTIFY_URL=
MAX_BOT_NOTIFY_URL=
ADMIN_TELEGRAM_IDS=
ADMIN_MAX_IDS=

# Локальный мок-бот для входа. НИКОГДА не включайте на публичном сервере.
MOCK_AUTH_ENABLED=true
AI_MOCK_DELAY_MS=700
AI_MOCK_MODE=success
AI_TIMEOUT_MS=7000
DATA_DIR=.data
NEXT_PUBLIC_SW_IN_DEV=false
`;

writeFileSync(target, content, "utf8");
console.log("Готово: создан .env.local со случайными локальными секретами.");
console.log("Запустите npm run dev и откройте http://localhost:3000");
