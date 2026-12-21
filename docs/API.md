# API — контракты

Базовый URL: `APP_URL` (локально `http://localhost:3000`). Для запросов из ботов
используйте `API_URL` — внутренний адрес этого же сервиса.

## Общие правила

- JSON-запросы: `Content-Type: application/json; charset=utf-8`.
- Загрузка заявки: `multipart/form-data`.
- Успешные ответы REST-эндпоинтов: `{ "success": true, "data": ... }`.
- Ошибки — всегда:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Понятное описание для пользователя"
  }
}
```

- **Исключение по ТЗ:** успешный `POST /api/ai/analyze-ticket` возвращает
  чистый JSON-объект контракта Qwen без обёртки `success/data`.
- Аутентификация браузера — HttpOnly-cookie `academy_session` с JWT (HS256).
- API также принимает `Authorization: Bearer <jwt>`.
- Внутренние запросы ботов защищены заголовком
  `X-Internal-Api-Key: <INTERNAL_API_KEY>`.
- Без сессии доступны `auth/init`, `auth/status`, health, чтение карты/комнат,
  `GET /api/settings/public`, поиск по QR и загруженные файлы. Создание заявок,
  AI-анализ, история, профиль и все `/api/admin/*` требуют сессию; для
  админ-операций дополнительно нужна роль `admin`.

## Авторизация

### `POST /api/auth/init`

Создаёт одноразовый `auth_token` на 5 минут и 6-значный код для ручного ввода.
Публичный.

Запрос:

```json
{ "provider": "telegram" }
```

`provider`: `telegram` или `max`; поле необязательно, по умолчанию `telegram`.
Для совместимости `tg` нормализуется в `telegram`.

Повторная отправка кода (кнопка «Отправить код повторно» на экране ожидания):

```json
{ "provider": "telegram", "replace_token": "<предыдущий auth_token>" }
```

- Старый `pending`-токен и его 6-значный код инвалидируются; polling по старому
  токену вернёт `TOKEN_INVALID`.
- Антиспам: новый код по тому же `replace_token` можно запросить не чаще раза
  в 30 секунд, иначе `429 RATE_LIMITED` с `retry-after` в тексте ошибки.
- Ответ такой же, как при первом `/api/auth/init`.

Ответ:

```json
{
  "success": true,
  "data": {
    "token": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    "code": "703957",
    "provider": "telegram",
    "expires_at": "2026-11-29T10:20:00.000Z",
    "expires_in": 300,
    "deep_link": "https://t.me/academy_bot?start=a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    "mock_auth_enabled": false
  }
}
```

`deep_link` равен `null`, если шаблон диплинка для провайдера не настроен.
`mock_auth_enabled` показывает фронтенду, можно ли рисовать локальную кнопку.

### `POST /api/auth/confirm`

Внутренний эндпоинт бота. Требует `X-Internal-Api-Key`.

Запрос:

```json
{
  "token": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "provider": "telegram",
  "messenger_user_id": "123456789",
  "username": "ivan_petrov",
  "first_name": "Иван",
  "last_name": "Петров"
}
```

- `token` — UUID из диплинка **или** 6-значный код с экрана входа.
- `provider` — строго `telegram` или `max`.
- `messenger_user_id` — строка (не число).
- `username`, `first_name`, `last_name` — необязательные, могут быть `null`.

Ответ:

```json
{
  "success": true,
  "data": {
    "user_id": 42,
    "is_new_user": true,
    "role": "student"
  }
}
```

Новый пользователь создаётся с ролью `student`, а его `telegram_id`/`max_id`
привязывается к профилю. Впервые вошедший пользователь заполняет профиль через
браузер. Если ID входит в `ADMIN_TELEGRAM_IDS` / `ADMIN_MAX_IDS`, новый
пользователь сразу получает `admin`. Существующая роль не перезаписывается.

Ошибки:

| HTTP | code | Когда |
| --- | --- | --- |
| 401 | `INVALID_API_KEY` | Нет или неверный `X-Internal-Api-Key` |
| 400 | `TOKEN_INVALID` | Токен не найден |
| 400 | `TOKEN_EXPIRED` | Прошло больше 5 минут |
| 400 | `TOKEN_ALREADY_USED` | Токен уже подтверждён |
| 400 | `PROVIDER_MISMATCH` | Токен выдан для другого мессенджера |

### `GET /api/auth/status?token=<uuid>`

Polling из браузера. В качестве `token` используется UUID из `/api/auth/init`.
При статусе `confirmed` устанавливает cookie сессии.

```json
{ "success": true, "data": { "status": "pending" } }
```

```json
{
  "success": true,
  "data": {
    "status": "confirmed",
    "user": {
      "id": 42,
      "first_name": "Иван",
      "last_name": "Петров",
      "role": "student",
      "group_name": null,
      "username": "ivan_petrov",
      "display_name": "Иван Петров",
      "initials": "ИП",
      "is_profile_complete": false,
      "created_at": "2026-11-29T10:15:30.000Z"
    }
  }
}
```

Также возможен `status: "expired"` — токен просрочен или подтверждён слишком
давно. Сессия по подтверждённому токену выдаётся в течение 5 минут после
истечения токена.

### `POST /api/auth/logout`

Очищает cookie. Ответ: `{ success: true, data: { logged_out: true } }`.

### `POST /api/dev/auth/confirm` — локальный мок-бот

Работает **только** при `MOCK_AUTH_ENABLED=true`. Имитирует бота для локальной
разработки и не требует знания `INTERNAL_API_KEY` в браузере.

```json
{ "token": "<uuid из /api/auth/init>", "as_admin": false }
```

`as_admin: true` подтверждает вход демо-администратором. При выключенном моке
возвращает `404 NOT_FOUND`. Никогда не включайте этот режим на публичном
сервере.

## Профиль

### `GET /api/users/me`

Требует сессию. Возвращает объект пользователя (аналогично `user` из
`/api/auth/status`), включая привязанные мессенджеры:

```json
{
  "success": true,
  "data": {
    "id": 42,
    "first_name": "Иван",
    "last_name": "Петров",
    "role": "student",
    "group_name": "ИС-21",
    "username": "ivan_petrov",
    "telegram_id": "123456789",
    "max_id": null,
    "display_name": "Иван Петров",
    "initials": "ИП",
    "is_profile_complete": true,
    "created_at": "2026-11-29T10:15:30.000Z"
  }
}
```

Эндпоинт всегда возвращает только пользователя из текущей сессии; запроса
профиля по чужому ID нет. Эти же поля используются на серверной странице
`/profile` (ФИО, роль, группа, мессенджеры, история своих заявок). Для
администратора на этой странице дополнительно встроена панель управления
заявками — она работает через те же `/api/tickets` и `PATCH /api/tickets/:id`.

### `PATCH /api/users/me`

Дозаполнение профиля. Требует сессию. Роль `admin` через этот эндпоинт не
выдаётся.

```json
{
  "first_name": "Иван",
  "last_name": "Петров",
  "role": "student",
  "group_name": "ИС-21"
}
```

- `role`: `student` или `teacher`.
- `group_name`: обязательна для студента, для преподавателя игнорируется и
  сохраняется как `null`.
- Ответ — обновлённый `user`.

### `DELETE /api/users/me`

Удаление **только своего** профиля; ID пользователя в URL не принимается,
поэтому удалить чужой профиль через этот эндпоинт нельзя. Доступно всем ролям,
включая `admin`. Требует сессию.

Каскадно удаляются:

- заявки пользователя (`tickets`) и их вложения (`attachments`), файлы на
  диске/в `.data/uploads`;
- связи `ticket_workstations` (в мок-БД — `workstation_ids` внутри заявки);
- `prevented_tickets` и статистика, привязанная к пользователю;
- `auth_tokens` пользователя.

Ограничение: **нельзя удалить последнего администратора** — вернётся
`409 CONFLICT` с сообщением. После успеха cookie сессии очищается.

```json
{
  "success": true,
  "data": {
    "user_id": 42,
    "deleted_tickets": 2,
    "deleted_attachments": ["/uploads/tickets/..."],
    "deleted_prevented": 1,
    "deleted_auth_tokens": 3
  }
}
```

## Карта и ПК

### `GET /api/rooms`

Публичный. Возвращает комнаты и агрегированные цвета.

```json
{
  "success": true,
  "data": {
    "rooms": [
      {
        "id": 1,
        "number": "1",
        "title": "Учебка",
        "floor": 3,
        "icon": "code",
        "specs_profile": "informatics",
        "brand_color_1": "#f2f2ef",
        "brand_color_2": null,
        "svg_coords": { "x": 88.5, "y": 59, "w": 8, "h": 29 },
        "yellow_threshold": null,
        "red_threshold": null,
        "status_color": "green",
        "open_tickets_count": 0,
        "affected_workstations_count": 0,
        "total_workstations": 4
      }
    ],
    "meta": {
      "total": 16,
      "green": 12,
      "yellow": 2,
      "red": 2,
      "open_tickets": 3
    }
  }
}
```

Правило цвета по умолчанию:

- `green` — нет открытых заявок и проблемных ПК;
- `yellow` — есть открытые заявки или проблемные ПК (по умолчанию от 1);
- `red` — открытая `critical`-заявка (если правило включено) или проблемных ПК
  не меньше `red_threshold` (по умолчанию 3).

Проблемный ПК — `status` `warning` или `broken`. Пороги задаются глобально в
настройках (`GET /api/settings/public` / `PATCH /api/admin/settings`) и могут
быть переопределены в конкретной аудитории (`yellow_threshold`,
`red_threshold`; `null` — использовать глобальные).

### `GET /api/rooms/:id`

Публичный. Возвращает комнату с массивом `workstations`:

```json
{
  "success": true,
  "data": {
    "id": 3,
    "number": "3",
    "title": "Учебная часть",
    "floor": 3,
    "icon": "network",
    "specs_profile": "informatics",
    "brand_color_1": "#f2f2ef",
    "brand_color_2": null,
    "svg_coords": { "x": 79, "y": 43, "w": 9.5, "h": 45 },
    "yellow_threshold": null,
    "red_threshold": null,
    "status_color": "red",
    "open_tickets_count": 1,
    "affected_workstations_count": 1,
    "total_workstations": 2,
    "workstations": [
      {
        "id": 8,
        "room_id": 3,
        "label": "PC-01",
        "pos_x": 25,
        "pos_y": 54,
        "status": "broken",
        "qr_token": "…",
        "api_url": "http://pc-8.academy.local:9100",
        "specs": {
          "os": "Windows 10 Pro 22H2",
          "cpu": "AMD Ryzen 5 5600",
          "ram_gb": 16,
          "disks": [
            { "drive": "C:", "model": "SATA SSD", "capacity_gb": 480, "free_gb": 54 }
          ],
          "monitor": "LG 24MP60G",
          "software": ["Cisco Packet Tracer", "Wireshark"]
        }
      }
    ]
  }
}
```

`pos_x`, `pos_y` — центры карточек ПК в процентах схемы класса.

### `GET /api/workstations/by-qr/:qr_token`

Публичный. Возвращает `{ workstation, room }` по значению QR-кода.

```json
{
  "success": true,
  "data": {
    "workstation": { "id": 13, "label": "PC-01", "room_id": 2, "qr_token": "…" },
    "room": { "id": 2, "number": "2", "floor": 3, "title": "Приёмная", "status_color": "yellow" }
  }
}
```

Объекты в примере сокращены; полные содержат все поля `Workstation` / `RoomSummary`.
Неизвестный токен → `404 QR_NOT_FOUND`.

QR-код на мониторе может содержать:

- сам `qr_token` (16 hex-символов);
- URL с `?qr=<token>` или `?qr_token=<token>`;
- URL вида `/qr/<token>` или `/workstations/by-qr/<token>`.

### `GET /api/settings/public`

Публичные параметры карты и форм:

```json
{
  "success": true,
  "data": {
    "room_color": {
      "yellow_threshold": 1,
      "red_threshold": 3,
      "critical_forces_red": true
    },
    "ai_analysis_enabled": true,
    "map_refresh_seconds": 30
  }
}
```

Если `ai_analysis_enabled = false`, форма заявки пропускает
`POST /api/ai/analyze-ticket` и сразу отправляет обращение администратору.
`map_refresh_seconds` задаёт период автообновления карты.

## ИИ-помощник

### `POST /api/ai/analyze-ticket`

Требует сессию. Запрос:

```json
{
  "room_id": 3,
  "workstation_ids": [29, 30],
  "raw_description": "Чёрный экран, мышка светится"
}
```

- `room_id` — существующая аудитория;
- `workstation_ids` — массив ID ПК этой аудитории; может быть пустым;
- `raw_description` — непустая строка до 2000 символов.

Успешный ответ (HTTP 200) — объект из ТЗ без обёртки:

```json
{
  "action": "self_fix",
  "advice_title": "Проверьте питание и кабель монитора",
  "advice_steps": [
    "Проверьте кнопку питания на нижней грани монитора LG 24MP60G.",
    "Проверьте кабель DisplayPort/HDMI с обеих сторон.",
    "Выберите источник сигнала на мониторе."
  ],
  "formatted_ticket": {
    "summary": "Учебка, ПК PC-04: нет изображения, системный блок работает.",
    "priority": "normal"
  }
}
```

`action: "create_ticket"` означает, что карточка самопомощи не показывается,
а заявка сразу отправляется с `formatted_ticket.summary` и
`formatted_ticket.priority`.

При недоступности AI-провайдера/таймауте 7 секунд:
`503 AI_UNAVAILABLE`. Фронтенд предлагает отправить заявку без ИИ.
Успешный ответ не оборачивается в `success`; ошибки — всегда в едином формате.

Ограничение: 30 запросов в минуту на пользователя (in-memory, один инстанс).
При превышении — `429 RATE_LIMITED`.

## Заявки

### `GET /api/tickets`

Требует сессию.

- Администратор получает все заявки; `?scope=mine` ограничивает его своими.
- Студент/преподаватель всегда получает только свои заявки.
- Фильтры (опционально): `status=new|in_progress|resolved` (можно несколько
  через запятую), `room_id`, `priority=normal|critical`, `search`.

Ответ:

```json
{
  "success": true,
  "data": {
    "tickets": [
      {
        "id": 5,
        "author_id": 4,
        "room_id": 1,
        "description": "Не включается монитор",
        "status": "new",
        "priority": "critical",
        "ai_summary": "Учебка, ПК PC-04: ...",
        "ai_advice_shown": false,
        "created_at": "2026-12-14T19:27:00.000Z",
        "updated_at": "2026-12-14T19:27:00.000Z",
        "author": {
          "id": 4,
          "first_name": "Демо",
          "last_name": "Пользователь",
          "role": "student",
          "group_name": "ИС-21",
          "username": "demo_user"
        },
        "room": { "id": 1, "number": "1", "title": "Учебка", "floor": 3 },
        "workstations": [
          {
            "id": 4,
            "label": "PC-04",
            "pos_x": 90,
            "pos_y": 68,
            "status": "broken",
            "api_url": "http://192.168.10.14:9100"
          }
        ],
        "attachments": [
          {
            "id": 1,
            "file_url": "/uploads/tickets/<uuid>/<uuid>.png",
            "file_type": "image",
            "file_name": "photo.png",
            "mime_type": "image/png",
            "size_bytes": 2048
          }
        ]
      }
    ],
    "meta": {
      "total": 5,
      "new": 2,
      "in_progress": 1,
      "resolved": 2,
      "prevented": 7
    }
  }
}
```

`meta` считается по всем доступным пользователю заявкам (до применения
фильтров); `prevented` — число предотвращённых ИИ заявок.

### `POST /api/tickets`

Требует сессию. **Без неё всегда `401 Unauthorized`** — до разбора тела.
Принимает `multipart/form-data`.

Поля:

| Поле | Обязательно | Описание |
| --- | --- | --- |
| `room_id` | да | ID аудитории |
| `workstation_ids` | да (может быть `[]`) | JSON-массив ID ПК, либо повторяющиеся поля/строка `1,2,3` |
| `description` | да | 1–2000 символов, обрезаются пробелы по краям |
| `priority` | нет | `normal` (по умолчанию) или `critical` |
| `ai_summary` | нет | Резюме ИИ, до 4000 символов |
| `ai_advice_shown` | нет | `true`/`false`; показывался ли совет самопомощи |
| `photos` | нет | До 5 файлов JPG/PNG/WebP, до 10 МБ каждый |
| `video` | нет | Один файл MP4/MOV, до 50 МБ |

Допустимые имена файловых полей: `photos`, `photo`, `photos[]`, `images`,
`image`, `video`, `videos`, `video[]`; неизвестное файловое поле
классифицируется по типу.

Пример:

```bash
curl -X POST http://localhost:3000/api/tickets \
  -H "Cookie: academy_session=<jwt>" \
  -F room_id=1 \
  -F 'workstation_ids=[4]' \
  -F description='Не включается монитор' \
  -F priority=normal \
  -F ai_summary='Учебка, PC-04: монитор не включается.' \
  -F ai_advice_shown=false \
  -F photos=@photo.jpg \
  -F video=@problem.mp4
```

Ответ `201`:

```json
{
  "success": true,
  "data": {
    "ticket": { "id": 5, "status": "new", "...": "полный объект Ticket" },
    "room_status_color": "red"
  }
}
```

После сохранения сервер отправляет уведомление в настроенные `notify`-URL
ботов (см. ниже). Ошибка доставки не отменяет заявку.

Возможные ошибки:

| HTTP | code | Когда |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Нет обязательного поля, слишком длинный текст, некорректный ID |
| 400 | `TOO_MANY_FILES` | Больше 5 фото или больше 1 видео |
| 400 | `WORKSTATION_NOT_FOUND` | ПК не относится к аудитории |
| 401 | `UNAUTHORIZED` | Нет/невалидна сессия |
| 404 | `ROOM_NOT_FOUND` | Нет аудитории |
| 413 | `FILE_TOO_LARGE` | Превышен лимит размера |
| 415 | `FILE_TYPE_NOT_ALLOWED` | Тип/расширение/сигнатура не подходят |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Тело не `multipart/form-data` |

### `GET /api/tickets/:id`

Требует сессию. Своя заявка или админ. `404 TICKET_NOT_FOUND`,
`403 FORBIDDEN` для чужой.

### `PATCH /api/tickets/:id`

Только администратор.

```json
{ "status": "in_progress" }
```

`status`: `new`, `in_progress`, `resolved`. Можно возвращать заявку в работу.
Ответ:

```json
{
  "success": true,
  "data": {
    "ticket_id": 5,
    "status": "resolved",
    "room_status_color": "green",
    "updated_at": "2026-12-14T19:40:00.000Z",
    "workstations": [
      { "id": 4, "status": "ok" }
    ],
    "ticket": { "id": 5, "status": "resolved", "...": "полный объект Ticket" }
  }
}
```

В одной операции пересчитываются `workstations.status` затронутых заявкой ПК и
`rooms.status_color`:

- ПК: любая открытая `critical`-заявка → `broken`; любая открытая →
  `warning`; иначе `ok`.
- Аудитория: см. правило цветов выше.

### `DELETE /api/tickets/:id`

Только администратор. Удаляет заявку, её связи с ПК, записи вложений и
локальные файлы загрузок. После удаления пересчитываются статусы затронутых ПК
и цвет аудитории.

```json
{
  "success": true,
  "data": {
    "ticket_id": 5,
    "room_id": 1,
    "room_status_color": "green",
    "deleted_attachments": ["/uploads/tickets/..."]
  }
}
```

Ошибки: `401 UNAUTHORIZED`, `403 FORBIDDEN` для не-админа,
`404 TICKET_NOT_FOUND`.

### `POST /api/tickets/prevented`

Требует сессию. Фиксирует заявку, предотвращённую советом ИИ. Запись в
`tickets` не создаётся.

```json
{
  "room_id": 1,
  "workstation_ids": [4],
  "ai_summary": "Очистка системного диска C: помогла."
}
```

Ответ `201` — запись счётчика. Используется кнопкой «Проблема решена».

### `PATCH /api/internal/tickets/:id/status`

Опциональный эндпоинт из ТЗ для inline-кнопок ботов. Требует
`X-Internal-Api-Key`.

```json
{
  "status": "in_progress",
  "provider": "telegram",
  "admin_messenger_id": "999888777"
}
```

`status`: только `in_progress` или `resolved`. Сервер находит пользователя по
`telegram_id`/`max_id` и проверяет роль `admin`.

Успех:

```json
{
  "success": true,
  "data": {
    "ticket_id": 5,
    "status": "in_progress",
    "room_status_color": "yellow",
    "updated_at": "2026-12-14T19:40:00.000Z"
  }
}
```

Ошибки: `401 INVALID_API_KEY`, `403 NOT_AN_ADMIN`, `404 TICKET_NOT_FOUND`.

## Администрирование

Все эндпоинты ниже требуют cookie-сессию с ролью `admin`. Без сессии —
`401 UNAUTHORIZED`, для студента/преподавателя — `403 FORBIDDEN`.

### Аудитории

`POST /api/admin/rooms` — создать аудиторию:

```json
{
  "number": "17",
  "title": "Лаборатория",
  "floor": 3,
  "icon": "code",
  "specs_profile": "informatics",
  "brand_color_1": "#e6e1d8",
  "brand_color_2": "#cfc9bd",
  "svg_coords": { "x": 3, "y": 5, "w": 12, "h": 20 },
  "yellow_threshold": null,
  "red_threshold": null
}
```

`brand_color_1` / `brand_color_2` — цвета `#RRGGBB`; `brand_color_2: null` даёт
сплошную заливку. Если поля не переданы при создании, применяются нейтральные
цвета по умолчанию. `PATCH /api/admin/rooms/:id` — частичное редактирование
(можно передать любое подмножество полей). `DELETE /api/admin/rooms/:id` —
удаление. Аудиторию с заявками/статистикой удалить нельзя (`409 CONFLICT`);
ПК без истории удаляются вместе с ней. Номер аудитории уникален; на карте
показывается `title`, а `number` (1–16 в сиде) — внутренний идентификатор.

### Компьютеры

`POST /api/admin/workstations`:

```json
{
  "room_id": 1,
  "label": "PC-13",
  "pos_x": 15,
  "pos_y": 35,
  "status": "ok",
  "api_url": "http://192.168.10.15:9100"
}
```

`PATCH /api/admin/workstations/:id` — частичное редактирование `label`,
`pos_x`, `pos_y`, `status`, `api_url`. `DELETE /api/admin/workstations/:id` —
удаление. ПК с заявками/статистикой удалить нельзя (`409 CONFLICT`).
`api_url` принимает `http(s)://...`, IP или `host:port`; `null`/пусто — сброс.
Статус `warning`/`broken` сразу влияет на цвет аудитории.

`PATCH /api/admin/workstations/positions` — пакетное сохранение расстановки и
подписей ПК из режима drag’n’drop:

```json
{
  "updates": [
    { "id": 12, "pos_x": 35.5, "pos_y": 60, "label": "ПК у окна" }
  ]
}
```

`pos_x`/`pos_y` — проценты (0–100), `label` — до 40 символов. В одном запросе
до 500 ПК; все изменения применяются атомарно. Ответ — `{ workstations: [...] }`.
Одиночный `PATCH /api/admin/workstations/:id` продолжает работать.

### Пользователи

- `GET /api/admin/users` — `{ users: User[] }`.
- `PATCH /api/admin/users/:id` — `{ "role": "student" | "teacher" | "admin" }`.
  Нельзя снять роль у последнего администратора (`409 CONFLICT`).

### Настройки

- `GET /api/admin/settings` — `{ settings, system }`, где `system` содержит
  название проекта, тип хранилища, `API_URL`, режим мок-входа и режим ИИ.
- `PATCH /api/admin/settings` — частичное обновление:

```json
{
  "room_color": {
    "yellow_threshold": 1,
    "red_threshold": 3,
    "critical_forces_red": true
  },
  "ai_analysis_enabled": true,
  "map_refresh_seconds": 30
}
```

`yellow_threshold` и `red_threshold` — целые 1–100, жёлтый не больше красного;
`map_refresh_seconds` — 10–600.

### Статистика

`GET /api/admin/stats?days=14` (1–90 дней). Возвращает `totals` (заявки по
статусам, предотвращённые, пользователи, аудитории, ПК, проблемные ПК),
`by_room` и `period` — массив по дням `{ date, tickets, prevented }`.

## Локальные загрузки

`GET /uploads/<path>` отдаёт файлы из `.data/uploads` с поддержкой
`Range`/`206` для видео. В production этот путь обычно перехватывает Nginx.
Маршрут исключён из кэша Service Worker.

## Уведомление ботов о новой заявке

После `POST /api/tickets` сервис (через `after`, не блокируя ответ) отправляет
`POST` на каждый настроенный URL из `TELEGRAM_BOT_NOTIFY_URL` /
`MAX_BOT_NOTIFY_URL` с заголовком `X-Internal-Api-Key`.

```json
{
  "ticket_id": 105,
  "room": { "id": 3, "number": "304", "floor": 3 },
  "workstations": [
    { "id": 12, "label": "PC-04" },
    { "id": 13, "label": "PC-05" }
  ],
  "author": {
    "first_name": "Алексей",
    "last_name": "Смирнов",
    "role": "student",
    "group_name": "ИС-21",
    "contact_username": "alex_smirnov"
  },
  "description": "На ПК-04 не включается монитор, на ПК-05 нет интернета.",
  "attachments": [
    {
      "file_url": "https://academy.example.com/uploads/tickets/<uuid>/<uuid>.jpg",
      "file_type": "image"
    }
  ],
  "admin_panel_url": "https://academy.example.com/admin?ticket=105",
  "created_at": "2026-11-29T10:15:30.000Z"
}
```

Соответствует формату из ТЗ; `workstations` и `attachments` могут быть пустыми
массивами. Ожидаемый ответ бота:
`{ "success": true, "data": { "delivered": true, "external_message_id": "..." } }`.

### Локальная заглушка уведомлений

Если `TELEGRAM_BOT_NOTIFY_URL` и `MAX_BOT_NOTIFY_URL` не заданы, а
`MOCK_AUTH_ENABLED=true`, тот же payload дописывается в
`DATA_DIR/mock-notifications.jsonl` (по умолчанию `.data/mock-notifications.jsonl`).
На публичном сервере с `MOCK_AUTH_ENABLED=false` файл не создаётся — это только
удобный способ увидеть исходящие уведомления без ботов.

## Служебные эндпоинты

- `GET /api/health` — `{ success: true, data: { status: "ok", service: "system-vizor-top" } }`.
- `POST /api/auth/init` и `GET /api/rooms*` не требуют сессии.
- `POST /api/tickets`, `POST /api/ai/analyze-ticket`, `PATCH /api/tickets/:id`,
  история и профиль требуют сессию; `PATCH /api/tickets/:id` — ещё и роль
  `admin`.

## Коды ошибок

| Код | HTTP (типично) | Значение |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Некорректные поля/JSON |
| `UNAUTHORIZED` | 401 | Нет или невалидна сессия |
| `INVALID_API_KEY` | 401 | Неверный `X-Internal-Api-Key` |
| `TOKEN_INVALID` / `TOKEN_EXPIRED` / `TOKEN_ALREADY_USED` | 400 | Ошибки auth-токена |
| `PROVIDER_MISMATCH` | 400 | Токен выдан для другого мессенджера |
| `FORBIDDEN` / `NOT_AN_ADMIN` | 403 | Недостаточно прав |
| `ROOM_NOT_FOUND` / `WORKSTATION_NOT_FOUND` / `TICKET_NOT_FOUND` / `QR_NOT_FOUND` | 404 (или 400 для ПК) | Объект не найден / не относится к комнате |
| `FILE_TYPE_NOT_ALLOWED` / `UNSUPPORTED_MEDIA_TYPE` | 415 | Неверный формат |
| `FILE_TOO_LARGE` | 413 | Превышен размер |
| `TOO_MANY_FILES` | 400 | Превышено количество файлов |
| `AI_UNAVAILABLE` | 503 | AI-провайдер недоступен/таймаут |
| `RATE_LIMITED` | 429 | Слишком много AI-запросов |
| `CONFIG_ERROR` / `INTERNAL_ERROR` | 500 | Ошибка конфигурации/сервера |
