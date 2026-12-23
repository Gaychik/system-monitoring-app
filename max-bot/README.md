# max-bot — Max-бот системы мониторинга неисправностей академии

## 1. Назначение и архитектура

`max-bot` полностью дублирует REST-контракты `tg-bot` для работы с мессенджером Max:
1. **Авторизация пользователей:** принимает `bot_started` / `/start <auth_token>` / 6-значный код и отправляет `POST /api/auth/confirm` с `provider: "max"` и строковым `messenger_user_id`.
2. **Уведомления сисадмину:** поднимает внутренний FastAPI-сервер на порту `3002` (`POST /notify`, заголовок `X-Internal-Api-Key`) с тем же JSON-контрактом, что и `tg-bot`.

```
+------------+   long polling (HTTPS)    +----------+   REST API + X-Internal-Api-Key   +----------+        +------------+
|  Max Bot   | <-----------------------> | max-bot  | --------------------------------> |  Next.js | <----> | PostgreSQL |
|    API     | <---- POST /messages      | (httpx + | <-------------------------------- |  (web:   |        |  (база     |
+------------+       PUT /messages       |  FastAPI)|  POST http://max-bot:3002/notify  |   3000)  |        |   данных)  |
                                         +----------+                                   +----------+        +------------+
```

---

## 2. Переменные окружения

| Переменная | Обязательная | По умолчанию | Описание |
|---|---|---|---|
| `BOT_TOKEN` | Да | — | Токен Max-бота. В логи не печатается. |
| `MAX_API_URL` | Нет | `https://platform-api.max.ru` | Базовый URL Max Bot API. |
| `API_URL` | Нет | `http://web:3000` | Адрес REST API Next.js внутри Docker-сети `academy_net`. |
| `INTERNAL_API_KEY` | Да | — | Общий секрет межсервисного взаимодействия (`X-Internal-Api-Key`). |
| `ADMIN_CHAT_ID` | Да | — | ID чата сисадмина в Max. |
| `BOT_HTTP_PORT` | Нет | `3002` | Внутренний порт FastAPI для `POST /notify`. |
| `LOG_LEVEL` | Нет | `INFO` | Уровень логирования (`DEBUG`, `INFO`, `WARNING`, `ERROR`). |
| `AUTH_TOKEN_TTL_SECONDS` | Нет | `300` | Срок жизни токена авторизации в секундах. |

---

## 3. Инструкция запуска и слияния с проектом №2 (`academy-support-web`)

```bash
cp .env.example .env
# Заполните BOT_TOKEN, INTERNAL_API_KEY (мин. 16 символов) и ADMIN_CHAT_ID в файле .env
docker compose up -d --build max-bot
```

В `.env` сервиса `web` (`academy-support-web`) укажите:
- `API_URL=http://web:3000`
- `MAX_BOT_NOTIFY_URL=http://max-bot:3002/notify`
- `MAX_DEEPLINK_TEMPLATE=https://max.ru/se1000006913_bot?start={token}`
- `ADMIN_MAX_IDS=<ID_админа_через_запятую>`
- `INTERNAL_API_KEY=<тот же ключ, что и в max-bot/.env>`

---

## 4. Примеры `curl` к `POST /notify`

Формат запроса и ответов полностью идентичен `tg-bot` (`http://max-bot:3002/notify`).

```bash
curl -X POST http://max-bot:3002/notify \
  -H "Content-Type: application/json; charset=utf-8" \
  -H "X-Internal-Api-Key: super-secret-internal-key" \
  -d '{
    "ticket_id": 42,
    "room_number": "305",
    "workstations": ["РС-01", "РС-04"],
    "author": {
      "first_name": "Иван",
      "last_name": "Петров",
      "role": "student",
      "group_name": "ИС-21"
    },
    "description": "Не включается монитор, мышка светится",
    "ai_summary": "Монитор Dell P2422H не подаёт признаков жизни...",
    "priority": "normal",
    "attachments": [],
    "admin_url": "https://help.academy.ru/admin/tickets/42"
  }'
```
