<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Проект «System Vizor Top» — контекст для следующего AI-агента

Этот раздел описывает проект, а не сгенерированные правила Next.js выше.

### Назначение и границы

- «System Vizor Top» — веб-сервис мониторинга неисправностей академии. Это **часть №2 ТЗ**:
  Next.js App Router, интерфейс и REST API.
- Вне зоны ответственности: SQL-миграции/сид PostgreSQL, Telegram- и Max-боты,
  сервер Qwen, Docker/Nginx/деплой. Для них в проекте есть контракты, моки и
  документация. Не меняйте их протоколы без согласования.
- Стек: Next.js 16, React 19, TypeScript strict, Tailwind CSS 4, PWA без Workbox,
  JWT на встроенных модулях Node.js. Единственная runtime-зависимость сверх
  стека — `html5-qrcode`. Не добавляйте UI-библиотеки и стейт-менеджеры.
- Язык интерфейса — русский. Приоритет — понятный, аккуратный продукт, а не
  только формальное выполнение ТЗ.

### Архитектура

- Данные идут через интерфейс `Repository` (`lib/server/db/repository.ts`).
  Сейчас подключена файловая мок-реализация с демо-данными (3-й этаж:
  16 аудиторий, 211 ПК, стартовые заявки). В мок-БД теперь хранятся и комнаты,
  и ПК, и `SystemSettings`; `config/floorplan.ts` и `config/workstations.ts` —
  только сид (схема 3-го этажа: два коридора, туалеты, вход/выход, лестницы).
  Замена на PostgreSQL — новая реализация интерфейса.
- Контракты API — в `docs/API.md`, интеграция с PostgreSQL/ботами/Qwen — в
  `docs/INTEGRATION.md`.
- Вход: mock-бот для локальной разработки, `auth_token` на 5 минут, 6-значный
  код, polling, JWT в HttpOnly-cookie. `MOCK_AUTH_ENABLED=true` только локально.
- ИИ: `lib/ai/index.ts` — единая точка вызова, `lib/ai/mock.ts` — заглушка с
  контрактом `self_fix` / `create_ticket`, таймаутом и fallback.
- Профили: `/profile` (`app/(app)/profile/page.tsx`,
  `components/profile/ProfileExperience.tsx`) показывает ФИО, роль, группу,
  привязанные Telegram/Max, статистику и историю только своих заявок. Для
  администратора внизу встроена панель управления заявками. Публичного профиля
  по ID нет; страница требует сессию и помечена `force-dynamic`.
- Уведомления без URL ботов при `MOCK_AUTH_ENABLED=true` пишутся в
  `.data/mock-notifications.jsonl` (`lib/server/notifications.ts`).
- Расширенная админ-панель: `/admin` (`components/admin/AdminPanel.tsx`) с
  разделами «Заявки», «Аудитории», «Компьютеры», «Пользователи», «Настройки»,
  «Статистика». CRUD-API — `app/api/admin/**`, проверка `requireAdmin` на
  каждом маршруте. `PATCH /api/admin/settings` меняет пороги цветов,
  `ai_analysis_enabled` и `map_refresh_seconds`. У ПК есть `api_url`.
- Админ перетаскивает ПК в режиме «Расстановка ПК»
  (`components/admin/WorkstationPlanEditor.tsx`); позиции и подписи
  сохраняются batch-запросом `PATCH /api/admin/workstations/positions`.
  Обычные пользователи видят расстановку без перетаскивания.
- Повторная отправка кода входа: `POST /api/auth/init` с `replace_token`
  инвалидирует старый токен; антиспам — 30 секунд (`AUTH_RESEND_COOLDOWN_SECONDS`).
- Удаление профиля: `DELETE /api/users/me` каскадно удаляет заявки, вложения
  (включая файлы), prevented-записи и auth_tokens, очищает cookie. Последний
  администратор удалиться не может (409). UI — в `ProfileExperience.tsx`.
- Удаление заявки — `DELETE /api/tickets/:id` (только админ), с очисткой
  вложений. `TicketDetailsModal` показывает быстрые ссылки в аудиторию/ПК.
- Карта и схема класса — SVG и конфиги `config/floorplan.ts`,
  `config/workstations.ts`.

### Темы и UI-токены

- Тема хранится в `localStorage` под ключом `academy-theme`; значения `light` /
  `dark`. Если выбора нет, используется системная тема.
- Тема выставляется атрибутом `data-theme` на `<html>`. До первой отрисовки её
  ставит inline-скрипт в `<head>` (`app/layout.tsx`), чтобы не было вспышки.
  `ThemeProvider` (`components/theme/ThemeProvider.tsx`) синхронизирует
  состояние, системную тему и другие вкладки.
- Переключатель — `components/theme/ThemeToggle.tsx`; он есть на входе,
  onboarding, в `AppShell` и на служебных экранах.
- Визуальный стиль — строгий академический: PT Serif в заголовках (переменная
  `--font-pt-serif` / утилита `font-display`), Inter в тексте, сине-серая
  палитра `brand` (#1f3a5f), тонкие рамки, радиусы 8–12px. Не возвращайте
  неоновые градиенты, большие blur-круги и «стеклянные» карточки.
- Семантические токены и тёмные переопределения — в `app/globals.css`.
  Для новых элементов используйте `bg-surface`, `bg-paper`, `bg-cream`,
  `text-ink`, `text-muted`, `border-line`, `bg-night` (тёмные акцентные панели),
  `bg-brand-solid` (заливка под белым текстом), `text-brand-ink` (текст на
  brand-soft). Не используйте `bg-white`/`bg-ink` для поверхностей: они не
  переключатся с темой. Исключение — полупрозрачные слои на заведомо тёмных
  панелях (`bg-white/10` и т.п.).
- Цвета SVG-схем — в CSS-переменных `--blueprint-*`, `--plan-*`, `--room-*`;
  не возвращайте туда жёсткие `#fff`/`rgba(...)`.
- Тёмная тема проверялась по контрасту статусов, карты, формы, модалок, админки
  и PWA-экранов. Перед UI-изменениями проверяйте обе темы.

### Команды и проверки

```bash
npm install
npm run setup:local     # создаёт .env.local, не перезаписывает существующий
npm run dev
npm run typecheck
npm run build
npm run smoke           # на запущенном сервере; меняет локальную мок-БД
npm run lan:info
```

- `.env.local`, `.data`, `.next`, `node_modules`, загрузки — в `.gitignore`.
  Не печатайте и не коммитьте секреты.
- `npm run smoke` требует `MOCK_AUTH_ENABLED=true` и запущенный сервер.
- Браузерная проверка ранее выполнялась через Playwright + Edge: вход,
  onboarding, карта, выбор ПК, ИИ-сценарии, админка, QR с тестовым видеопотоком,
  PWA/offline, мобильный viewport, светлая/тёмная тема. Playwright не входит в
  зависимости проекта.
- Страницы и API — App Router. Полезные документы Next.js 16 лежат в
  `node_modules/next/dist/docs/`; особенно
  `app/guides/preventing-flash-before-hydration.md`.

### Документация и текущее состояние

- `README.md` — обзор, запуск, скриншоты, ограничения.
- `docs/API.md` — REST-контракты и коды ошибок.
- `docs/INTEGRATION.md` — PostgreSQL, боты, Qwen.
- `docs/LAN.md` — доступ с ПК колледжа, HTTPS/Nginx и почему автоматический
  мониторинг всех ПК — отдельный модуль.
- `STATUS.docx` — статус проекта простыми словами: что готово, что не сделано
  и отдельный список всех заглушек с местами замены.
- Тема, LAN-скрипты и документация уже реализованы; PWA, QR, ИИ-fallback и
  админка работают. Профили пользователя и администратора реализованы.
  Статус ПК формируется по заявкам и ручным статусам администратора; поле
  `api_url` готово для будущего агента мониторинга, само подключение к ПК по
  сети в часть №2 не входит.
- При изменении offline-страницы или её статики поднимайте версию
  `CACHE_NAME` в `public/sw.js`, иначе у установленных PWA останется старый
  offline-кэш.
- GitHub: `https://github.com/Holzzzzz/academy-support-web` (владелец Holzzzzz).
  Публикация должна выполняться без хардкода токенов.

### Правила работы

- Не удаляйте управляемые блоки Next.js в этом файле: `next dev`/`next build`
  перезаписывает их; добавляйте свой текст только вне маркеров.
- Не сканируйте и не контролируйте произвольные компьютеры колледжа без
  отдельного согласования: это вне части №2 и потенциально нарушает ИБ.
- После изменений обновляйте затронутые документы и проверяйте,
  что `.env.local`/`.data` не попали в Git.
