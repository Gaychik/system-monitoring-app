# Боты мониторинга академии (Telegram + MAX)

Два сервиса:

- `tg-bot` — Telegram-бот (aiogram, long polling) + внутренний FastAPI `/notify`;
- `max-bot` — бот мессенджера MAX (httpx long polling) + внутренний FastAPI `/notify`.

Оба подтверждают вход на портал (`POST /api/auth/confirm` Next.js), отправляют
уведомления о заявках сисадмину и отвечают на команды `/start`, `/status`, `/help`.

> **Слияние с ядром `academy-support-web`.** При переносе в ядро весь каталог
> этого проекта размещается под `bots/` (вместе с `tg-bot/` и `max-bot/`), а
> единый стек «ядро `web` + `tg-bot` + `max-bot`» поднимается корневым
> `docker-compose.yml` ядра в сети `academy_net`. Файлы `.env` при этом лежат в
> `bots/tg-bot/.env` и `bots/max-bot/.env`. Команды ниже выполняются из каталога
> ботов (`bots/` в объединённом проекте), если не указано иное.
> `scripts/install-server.sh` и `bots/docker-compose.yml` поднимают **только
> ботов**; для полного стека после слияния используйте корневой
> `docker compose up -d --build` в `academy-support-web`.

## Структура

```
tg-bot/                 Telegram-бот (код, Dockerfile, тесты, .env.example)
max-bot/                MAX-бот (код, Dockerfile, тесты, .env.example)
tests/contract/         контрактные тесты общего JSON-контракта обоих ботов
tests/integration/      сквозные тесты против реально запущенного ядра (по env)
scripts/run-tests.sh    запуск всех тестов (в Docker и локально на Linux)
scripts/install-server.sh  подготовка и запуск на сервере (Docker, только боты)
docker-compose.yml      автономный запуск обоих ботов (без ядра; в корне ядра есть общий стек)
docker-compose.test.yml запуск тестов в контейнере
Dockerfile.test         образ для тестов
run-tests.cmd           запуск тестов в Docker на Windows (двойной щелчок)
```

## Секреты (токены)

- Токены хранятся **только** в `tg-bot/.env` и `max-bot/.env`.
- Эти файлы исключены из Git (`.gitignore`) и из контекста сборки Docker
  (`.dockerignore`), в образы не попадают, в логи не выводятся (есть редактирование секретов).
- В репозитории лежат только шаблоны `.env.example` с заглушками.
- На сервере файлы `.env` должны иметь права `600` (скрипт `install-server.sh` выставляет их сам).
- Тестовый контейнер секреты не получает — тесты работают на моках.

## Запуск на сервере (Linux, Docker)

1. Установите Docker Engine и плагин `docker compose` (v2), включите автозапуск:
   `sudo systemctl enable --now docker`.
2. Скопируйте проект на сервер (git clone или архив).
3. Создайте `.env`:
   ```bash
   cp tg-bot/.env.example tg-bot/.env
   cp max-bot/.env.example max-bot/.env
   ```
   Впишите в них `BOT_TOKEN` (Telegram — от `@BotFather`, MAX — от MasterBot),
   `INTERNAL_API_KEY` (одинаковый для обоих ботов и для веб-сервиса Next.js, минимум 16 символов),
   `ADMIN_CHAT_ID` и при необходимости `API_URL` (например `http://web:3000`, если веб-сервис
   поднимается в той же Docker-сети `academy_net`).
   Либо скопируйте уже готовые `.env` с рабочей машины (`scp`).
4. Запуск (сборка, подъём, ожидание healthcheck):
   ```bash
   sh scripts/install-server.sh --with-tests   # сначала тесты, затем запуск
   # или просто:
   sh scripts/install-server.sh
   ```
5. Полезные команды:
   ```bash
   docker compose ps                  # статус и healthcheck
   docker compose logs -f tg-bot max-bot
   docker compose restart tg-bot      # перезапуск одного сервиса
   docker compose down                # остановка
   docker compose up -d --build       # обновление после git pull
   ```

Контейнеры работают в изолированной сети `academy_net`, порты `3001`/`3002` наружу
**не** публикуются (`expose`), внутри образа процесс запущен под непривилегированным
пользователем, корневая ФС read-only. Политика `restart: unless-stopped` поднимает
ботов после перезагрузки сервера и падений. При временных сетевых ошибках
(недоступен `api.telegram.org` / `platform-api.max.ru`) бот не падает, а переподключается
с экспоненциальной задержкой; при неверном токене (401/403) завершается с кодом 1.

Если веб-сервис Next.js недоступен, `/start` (подтверждение входа) и `/notify`
не смогут достучаться до ядра; `/help` работает, а `/status` просто подсказывает,
где посмотреть статус на портале (в ядре нет API «статус по ID мессенджера»).

## Тесты в Docker

```bash
# Windows: двойной щелчок по run-tests.cmd
# или из терминала:
docker compose -f docker-compose.test.yml build
docker compose -f docker-compose.test.yml run --rm tests

# Linux/macOS/сервер:
sh scripts/run-tests.sh                      # если зависимости установлены локально
docker compose -f docker-compose.test.yml run --rm --build tests
```

Тесты состоят из трёх наборов: `tg-bot/tests` (34), `max-bot/tests` (12),
`tests/contract` (5) — итого 51 тест на моках. Вывод pytest (`-v`) показывает
каждый тест по имени.

Дополнительно есть сквозные тесты `tests/integration` (5 тестов: подтверждение
входа, смена статуса заявки и доставка уведомления) против **реального**
запущенного ядра. Они не входят в `run-tests.sh` и пропускаются, пока не заданы
`CORE_BASE_URL` и `CORE_INTERNAL_API_KEY`; порядок запуска описан в шапке
`tests/integration/test_core_integration.py`.

## Переменные окружения

| Переменная | Обязательная | По умолчанию | Описание |
|---|---|---|---|
| `BOT_TOKEN` | Да | — | Токен бота (Telegram — `@BotFather`, MAX — MasterBot) |
| `INTERNAL_API_KEY` | Да | — | Общий секрет `X-Internal-Api-Key` (мин. 16 символов) |
| `ADMIN_CHAT_ID` | Да | — | ID чата/группы сисадминов для уведомлений |
| `API_URL` | Нет | `http://web:3000` | Адрес REST API Next.js в сети `academy_net` |
| `BOT_HTTP_HOST` | Нет | `0.0.0.0` | Адрес внутреннего FastAPI (не публиковать наружу) |
| `BOT_HTTP_PORT` | Нет | `3001` / `3002` | Порт внутреннего FastAPI (`/notify`, `/health`) |
| `MAX_API_URL` | Нет | `https://platform-api.max.ru` | Базовый URL Max Bot API |
| `LOG_LEVEL` | Нет | `INFO` | Уровень логирования |
| `AUTH_TOKEN_TTL_SECONDS` | Нет | `300` | Время жизни токена авторизации |
| `TELEGRAM_PROXY_URL` (tg-bot) | Нет | — | Прокси для Telegram Bot API, если `api.telegram.org` недоступен напрямую: `socks5://host:1080`, `socks5://user:pass@host:1080` или `http://host:3128`. Можно перечислить несколько через запятую — бот автоматически переключится на рабочий (проверка каждые 60 с и при старте). Слово `direct` в списке означает прямое подключение (через VPN/обычную сеть). В `tg-bot/.env.example` стоит `direct` + публичные прокси как резерв |

## Совместимость с ядром `Holzzzzz/academy-support-web`

Контракты ботов сверены с ядром (ветка `main`, коммит `ae40a8d`) и закреплены
в `tests/contract/test_bot_contracts.py`; сквозная проверка против реального
ядра выполняется через `tests/integration/test_core_integration.py`:

- `POST /api/auth/confirm` — тело `{token, provider, messenger_user_id (строка),
  username, first_name, last_name}`, заголовок `X-Internal-Api-Key`; обрабатываются
  коды `TOKEN_INVALID`, `TOKEN_EXPIRED`, `TOKEN_ALREADY_USED`, `PROVIDER_MISMATCH`,
  `INVALID_API_KEY`. Ядро показывает 6-значный код группами по три цифры (`123 456`), поэтому
  оба бота нормализуют `123 456`, `123-456` и `123 456` в `123456` перед вызовом API.
- `PATCH /api/internal/tickets/{id}/status` — тело `{status, provider,
  admin_messenger_id (строка)}`; коды `INVALID_API_KEY` (401), `NOT_AN_ADMIN` (403),
  `TICKET_NOT_FOUND` (404), `VALIDATION_ERROR` (400).
- `POST /notify` — принимает точный payload ядра (`room.number`,
  `workstations[].label`, `admin_panel_url`, `author.contact_username`) и старый
  плоский вариант; отвечает `{success: true, data: {delivered, external_message_id}}`.
- `GET /api/auth/me` в ядре отсутствует, поэтому боты его больше не вызывают.

Чтобы связать ботов с ядром в Docker-сети `academy_net`:

1. Оба контейнера ботов уже подключены к `academy_net`; контейнер ядра должен
   называться `web` (или укажите его адрес в `API_URL` в обоих `.env`).
2. `INTERNAL_API_KEY` в `tg-bot/.env`, `max-bot/.env` и в окружении ядра должен
   быть одинаковым (не короче 16 символов).
3. В окружении ядра задайте `TELEGRAM_BOT_NOTIFY_URL=http://tg-bot:3001/notify`
   и `MAX_BOT_NOTIFY_URL=http://max-bot:3002/notify`, а также шаблоны диплинков
   `TELEGRAM_DEEPLINK_TEMPLATE=https://t.me/<ваш_бот>?start={token}` и
   `MAX_DEEPLINK_TEMPLATE=https://max.ru/<ваш_бот>?start={token}`.

## Команды ботов

| Команда | Описание |
|---|---|
| `/start` | Приветствие / вход по диплинку `?start=<token>` или 6-значному коду (можно отправлять как `123456`, `123 456` или `123-456`); неверный/истёкший/использованный код и код не из 6 цифр отклоняются с понятной ошибкой |
| `/status` | Подсказка, где на портале посмотреть статус входа и привязки (без запроса к API) |
| `/help` | Справка |
