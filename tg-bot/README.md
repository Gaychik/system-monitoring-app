# tg-bot — Telegram-бот системы мониторинга неисправностей академии

## 1. Назначение и архитектура

`tg-bot` решает две задачи в системе мониторинга компьютерных классов академии:
1. **Безопасная авторизация (Magic Link / 6-значный код):** подтверждает личность студента или преподавателя по диплинку `/start <auth_token>` или одноразовому 6-значному коду через внутренний REST API Next.js (`POST /api/auth/confirm`).
2. **Мгновенные уведомления сисадмину:** поднимает внутренний HTTP-сервер FastAPI (`POST /notify`), принимает заявки от Next.js, отправляет структурированное сообщение с фото/видео и inline-кнопками (`🛠 Взять в работу`, `✅ Решено`) в чат администраторов (`ADMIN_CHAT_ID`) и обновляет статус заявки через `PATCH /api/tickets/:id`.

Бот работает за NAT академии в режиме **long polling** (не требует белого IP и входящих вебхуков) и **никогда не обращается к PostgreSQL напрямую**.

```
+------------+   long polling (HTTPS)    +----------+   REST API + X-Internal-Api-Key   +----------+        +------------+
|  Telegram  | <-----------------------> |  tg-bot  | --------------------------------> |  Next.js | <----> | PostgreSQL |
|  Bot API   | <---- sendMessage /       | (aiogram | <-------------------------------- |  (web:   |        |  (база     |
+------------+       media / edit        | +FastAPI)|   POST http://tg-bot:3001/notify  |   3000)  |        |   данных)  |
                                         +----------+                                   +----------+        +------------+
```

---

## 2. Переменные окружения

| Переменная | Обязательная | По умолчанию | Описание |
|---|---|---|---|
| `BOT_TOKEN` | Да | — | Секретный токен бота от `@BotFather`. В логи не печатается. |
| `API_URL` | Нет | `http://web:3000` | Адрес REST API Next.js внутри Docker-сети `academy_net`. |
| `INTERNAL_API_KEY` | Да | — | Общий секрет межсервисного взаимодействия (`X-Internal-Api-Key`). |
| `ADMIN_CHAT_ID` | Да | — | ID чата/супергруппы сисадмина (например, `-1001234567890`). |
| `BOT_HTTP_PORT` | Нет | `3001` | Внутренний порт FastAPI для `POST /notify` (наружу не пробрасывается). |
| `LOG_LEVEL` | Нет | `INFO` | Уровень логирования (`DEBUG`, `INFO`, `WARNING`, `ERROR`). |
| `AUTH_TOKEN_TTL_SECONDS` | Нет | `300` | Срок жизни токена авторизации в секундах (5 минут). |

---

## 3. Инструкция запуска и слияния с проектом №2 (Next.js)

### Быстрый запуск

```bash
cp .env.example .env
# Заполните BOT_TOKEN, INTERNAL_API_KEY и ADMIN_CHAT_ID в файле .env
docker compose up -d --build tg-bot
```

### Слияние с сервисом №2 (Next.js)

1. Скопируйте каталог `tg-bot/` в корень общего репозитория рядом с директорией `web/`.
2. В общем `docker-compose.yml` убедитесь, что оба сервиса подключены к одной изолированной сети `academy_net`, а `tg-bot` **не** публикует порт `3001` наружу (`expose: ["3001"]`, без `ports:`):
   ```yaml
   services:
     tg-bot:
       build: ./tg-bot
       env_file: ./tg-bot/.env
       restart: unless-stopped
       expose:
         - "3001"
       networks:
         - academy_net
   ```
3. В `.env` сервиса `web` (`academy-support-web`) укажите:
   - `API_URL=http://web:3000`
   - `TELEGRAM_BOT_NOTIFY_URL=http://tg-bot:3001/notify`
   - `TELEGRAM_DEEPLINK_TEMPLATE=https://t.me/Academy_Monitoring_bot?start={token}`
   - `ADMIN_TELEGRAM_IDS=<ID_админа_через_запятую>` (чтобы при первом входе выдавалась роль `admin` для inline-кнопок)
   - `INTERNAL_API_KEY=<тот же ключ, минимум 16 символов, что и в tg-bot/.env>`

---

## 4. Как получить `BOT_TOKEN` и `ADMIN_CHAT_ID`

### Получение `BOT_TOKEN`
1. Откройте Telegram и напишите боту `@BotFather`.
2. Выполните команду `/newbot`, задайте имя и username (должен заканчиваться на `bot`).
3. Скопируйте выданный токен вида `123456789:AAH...` в `BOT_TOKEN`.

### Получение `ADMIN_CHAT_ID`
1. Создайте группу или супергруппу для системных администраторов и добавьте в неё вашего бота (выдайте права на отправку сообщений и медиа).
2. Отправьте в группу любое тестовое сообщение.
3. Откройте в браузере (или через `curl`) запрос к Telegram API:
   ```bash
   curl -s "https://api.telegram.org/bot<BOT_TOKEN>/getUpdates"
   ```
4. Найдите объект `"chat": {"id": -1001234567890, ...}` и перенесите значение `id` в `ADMIN_CHAT_ID`.

---

## 5. Примеры `curl` к `POST /notify` и ожидаемые ответы

> Внутренний порт `3001` доступен только внутри сети `academy_net` (например, из контейнера `web` или через `docker compose exec`).

### Успешная отправка уведомления (`200 OK`)

```bash
curl -X POST http://tg-bot:3001/notify \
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
    "attachments": [
      {"file_url": "/uploads/2024/05/abc.jpg", "file_type": "image"},
      {"file_url": "/uploads/2024/05/def.mp4", "file_type": "video"}
    ],
    "admin_url": "https://help.academy.ru/admin/tickets/42"
  }'
```

Ожидаемый ответ:
```json
{
  "success": true,
  "data": {
    "delivered": true,
    "external_message_id": "12345"
  }
}
```

### Отсутствующий или неверный ключ (`401 Unauthorized`)

```bash
curl -X POST http://tg-bot:3001/notify \
  -H "Content-Type: application/json" \
  -d '{"ticket_id": 42}'
```

Ожидаемый ответ:
```json
{
  "success": false,
  "error": {
    "code": "INTERNAL_KEY_INVALID",
    "message": "Неверный или отсутствующий внутренний ключ"
  }
}
```

### Ошибка отправки в Telegram (`502 Bad Gateway`)

```json
{
  "success": false,
  "error": {
    "code": "TELEGRAM_SEND_FAILED",
    "message": "Не удалось отправить уведомление в Telegram"
  }
}
```

---

## 6. Troubleshooting

- **`401 Unauthorized` (`INTERNAL_KEY_INVALID` / `INVALID_API_KEY`) от API или `/notify`:**
  Проверьте, что `INTERNAL_API_KEY` в `tg-bot/.env` посимвольно совпадает с `INTERNAL_API_KEY` в Next.js (`web`), а заголовок передаётся как `X-Internal-Api-Key`.
- **`429 Too Many Requests` от Telegram:**
  Telegram временно ограничил частоту отправки сообщений (flood control). Бот автоматически перехватывает `TelegramAPIError`, пишет предупреждение в лог и не падает. Если уведомлений много, объедините их на стороне очереди или снизьте частоту вызовов `/notify`.
- **Бот не отвечает на `/start` и команды:**
  1. Проверьте логи polling в stdout: `docker compose logs -f tg-bot`.
  2. Убедитесь, что в логах есть `Starting tg-bot` и нет ошибок `TelegramUnauthorizedError` (неверный `BOT_TOKEN`) или сетевых таймаутов к `api.telegram.org`.
  3. Проверьте доступность контейнера `web` внутри `academy_net`: `docker compose exec tg-bot python -c "import httpx; print(httpx.get('http://web:3000').status_code)"`.
