# AGENTS.md — Todo

## Кратко о проекте

Минималистичное Todo-приложение **с серверной частью и аутентификацией**: регистрация/вход
по логину+паролю, у каждого пользователя **свой** список задач (SQLite, Bearer-токены в заголовке
`Authorization`). Монорепозиторий:

- **`apps/frontend/`** — Vue 3 (SFC, Composition API) + Vite 6 + Tailwind CSS 4. Статический SPA.
- **`apps/backend/`** — Node.js + Express 4 + **SQLite** (встроенный `node:sqlite`, без нативных
  зависимостей). REST API `/api/auth/*` + `/api/todos`. Требуется **Node ≥ 23.4** (локально стоит v26).

**Функционал:**
- регистрация / вход / выход; сессии в БД (TTL 30 дней), токен на фронте в `localStorage` (`vue-todo:token`)
- задачи хранятся **в БД** (таблица `todos`: id, text, done, created_at, user_id) и персональны
- добавление задач (Enter / кнопка), отметка о выполнении (чекбокс, зачёркивание)
- редактирование по двойному клику (Enter — сохранить, Esc — отмена)
- удаление задачи (кнопка ✕ при наведении), фильтры «Все / Активные / Выполненные»,
  счётчик оставшихся, «Очистить выполненные»
- список обновляется через опрос API каждые 5 секунд (несколько устройств у одного пользователя)
- в `localStorage` живут: тёмная тема (`vue-todo:dark`) и токен сессии (`vue-todo:token`)
- экран входа/регистрации (`AuthView.vue`) ↔ список задач; при 401 — разлогин и возврат на вход

## API (backend, порт 3001 локально / 3000 в docker)

| Метод    | Путь               | Тело            | Ответ            |
|----------|--------------------|-----------------|------------------|
| GET      | `/api/health`      | —               | `{ok:true}`      |
| POST     | `/api/auth/register` | `{username, password}` | 201 `{token, user}`; 400/409 |
| POST     | `/api/auth/login`  | `{username, password}` | 200 `{token, user}`; 401 |
| POST     | `/api/auth/logout` | — (Bearer)      | 204              |
| GET      | `/api/auth/me`     | — (Bearer)      | `{id, username}` |
| GET      | `/api/todos`       | — (Bearer)      | массив своих задач; 401 без токена |
| POST     | `/api/todos`       | `{text}` (Bearer) | 201, задача     |
| PATCH    | `/api/todos/:id`   | `{text?, done?}` (Bearer) | задача; чужой id → 404 |
| DELETE   | `/api/todos/:id`   | — (Bearer)      | 204              |
| DELETE   | `/api/todos/done`  | — (Bearer)      | `{deleted:n}`    |

Пароли — `crypto.scrypt` (без нативных зависимостей), username 3–32 символа `[a-zA-Z0-9_.-]`
(case-insensitive unique), пароль ≥ 6 символов.

## Где запущен ( prod )

- **Параметры окружения** (домен, IP, SSH-доступ, email Let's Encrypt) — в файле
  **`agent-config.md`** (локальный, в `.gitignore`, в репозитории не хранится). Отсюда
  берём `PROD_URL`, `SSH_HOST/SSH_PORT/SSH_USER/SSH_KEY`, `LETSENCRYPT_EMAIL`, `DOMAIN`.
- **Сервер:** Ubuntu 24.04, Docker; SSH-доступ — по параметрам из `agent-config.md`
  (в проекте настроен MCP-сервер `ssh-mcp` в локальном `.pi/mcp.json` — те же параметры,
  инструменты `ssh-mcp_*` для команд и SFTP)
- **Схема:**
  - `/opt/nginx-proxy` — `nginxproxy/nginx-proxy` (порты 80/443) + `nginxproxy/acme-companion`
    (сертификат Let's Encrypt, автопродление). Конфиг продублирован в репозитории: `deploy/nginx-proxy/docker-compose.yml`
  - `/opt/todolist` — приложение, `docker compose`. **ОДИН образ** (multi-stage Dockerfile):
    внутри контейнера один Express (порт 3000) раздаёт `/api/*` из backend и всё остальное —
    собранный фронтенд из `/app/public` (SPA-fallback на index.html). Отдельного nginx в контейнере НЕТ.
  - SQLite в docker-томе: `todo-data:/data`, `DB_PATH=/data/todos.db` — данные переживают пересборку образа
  - общая внешняя docker-сеть `proxy`; маршрутизация через `VIRTUAL_HOST` / `VIRTUAL_PORT` / `LETSENCRYPT_HOST`
  - автозапуск: контейнеры `restart: unless-stopped`, Docker-сервис enabled — всё стартует вместе с сервером
- **HTTP → HTTPS:** 301-редирект делает nginx-proxy

## Локальная разработка — БЕЗ Docker, только нативный запуск JS

⚠️ Docker локально **не запускаем**. Два терминала из корня проекта:

```bash
# зависимости ставятся ОТДЕЛЬНО в каждом приложении (в корневом package.json их нет):
cd apps/backend  && npm install
cd ../frontend   && npm install

# дальше — два терминала из корня проекта:
npm run dev:backend    # Express + SQLite на http://localhost:3001 (node --watch)
npm run dev:frontend   # Vite с HMR на http://localhost:5173, проксирует /api → :3001
npm run build          # продакшн-сборка фронтенда → apps/frontend/dist
```

Прокси `/api` в dev-режиме работает только когда запущен backend (порт 3001).

- БД локально: `apps/backend/data/todos.db` (создаётся автоматически; в `.gitignore`,
  как и `*.db*`, `apps/backend/data/`, `.env`). На бою — docker-том.
- Проверка «как в проде» без Docker:
  `PORT=3002 DB_PATH=... PUBLIC_DIR=apps/frontend/dist node apps/backend/src/server.js`
  — Express раздаёт и `/api`, и статику с SPA-fallback.

## Как обновлять на сервере

Из корня проекта (Windows):

```powershell
powershell -ExecutionPolicy Bypass -File deploy.ps1
```

Скрипт: загружает `apps/` + корневые файлы (`package.json`, `Dockerfile`, `docker-compose.yml`,
`.dockerignore`) в `/opt/todolist` → `docker compose up -d --build` → проверяет ответ сайта и
`/api/health`. После деплоя проверь:
`curl -s -o /dev/null -w "%{http_code}" <PROD_URL из agent-config.md>/` → ожидается `200`.

⚠️ `deploy.ps1` должен храниться в кодировке **UTF-8 с BOM** — PowerShell 5.1 читает `.ps1` без BOM
как ANSI и ломается на кириллице. Если файл перезаписали без BOM, перекондируйте:
`powershell -NoProfile -Command '$c = Get-Content -Raw -Encoding UTF8 deploy.ps1; [System.IO.File]::WriteAllText((Resolve-Path deploy.ps1).Path, $c, (New-Object System.Text.UTF8Encoding $true))'`

Ручное управление на сервере:

```bash
cd /opt/todolist
docker compose up -d --build     # пересобрать и перезапустить
docker compose logs -f           # логи приложения
docker volume inspect todolist_todo-data   # где лежит SQLite-том
docker logs nginx-proxy          # логи прокси
docker logs acme-companion       # логи сертификата (Let's Encrypt)
cd /opt/nginx-proxy && docker compose up -d   # прокси-стек
```

## Текущее состояние

- **Прод развёрнут и проверен** (деплой 16.12.2026, аутентификация, коммит `ace7bea`):
  `PROD_URL` → 200, HTTP→HTTPS 301; регистрация/вход работают; `/api/todos` без
  токена → 401 (ожидаемо, публичного общего списка больше нет); UTF-8 (кириллица/中文/эмодзи)
  сверен через публичный API; том `todolist_todo-data` смонтирован в `/data`.
  Старые задачи без владельца (`user_id IS NULL`) удалены при деплое 16.12.2026 (решение: данные не важны).
  ТЗ задачи: `tasks/001-user-auth.md`.
- Контейнер на бою: `todolist` (образ `todolist-todolist`), внутри — Express на 3000 (`/api` + статика).
- Задачи из старого `localStorage` (`vue-todo:items`) в БД не мигрировались — список начался с пустого.

## Тестирование

- **Jest** в `apps/backend`: e2e (реальный серверный процесс + HTTP на случайном порту,
  временная SQLite) и unit (чистая логика). Скрипты из корня: `npm test`, `npm run test:unit`,
  `npm run test:e2e`.
- Покрытие: аутентификация (`tests/e2e/auth.test.js`), задачи — создание/выполнение/удаление
  (`tests/e2e/todos.test.js`), пароли/username (`tests/unit/security.test.js`).
- **Как запускать и по какому принципу писать тесты — см. `docs/testing.md`.**
  Новый функционал сопровождается тестами; перед сдачей прогоняется весь набор `npm test`.

## Субагент-разработчик (code-implementer)

**Весь код в проекте пишется через субагента-разработчика** — скил
`.pi/skills/code-implementer/SKILL.md`. Оркестратор (этот агент) код руками НЕ пишет —
даже правки после красных тестов передаются субагенту.

- **Модель субагента (текстом, пользователь может поменять): `llama.cpp/qwen4-35b`**.
  Запуск: `pi -p --model llama.cpp/qwen4-35b "<задача>"` (синхронно, из корня проекта,
  один субагент за раз). Список моделей: `pi --list-models`; чтобы поменять — замени
  `llama.cpp/qwen4-35b` в `AGENTS.md`, `code-implementer`, `task-solver`, `task-batch-solver`.
- **Объёмные задачи** (реализация ТЗ из `tasks/`, крупный рефакторинг, новая функциональность)
  — вызывай именно этого субагента точечно под конкретную задачу: он пишет код строго по
  плану и проверяет **только билд и запуск** (`npm run build`, старт backend + `/api/health`).
- Работоспособность функционала, прогон `npm test`, критерии приёмки, коммиты и сдача задач —
  на оркестраторе (скиллы `task-solver` / `task-batch-solver` описывают этот процесс).
- Мелкие правки по явной просьбе пользователя («поправь строчку», «поменяй текст») допустимы
  напрямую — субагент нужен для разработки функциональности.

## Важные нюансы

- **БД** — SQLite через встроенный `node:sqlite` (`DatabaseSync`). Ничего компилировать/ставить
  не нужно, но требуется Node ≥ 23.4 (локально v26, в образе `node:24-alpine`).
- **Миграция при старте** (`server.js`): если у `todos` нет колонки `user_id` — `ALTER TABLE` +
  `DELETE FROM todos WHERE user_id IS NULL` (идемпотентно, в транзакции). Таблицы `users`/`sessions`
  создаются через `CREATE TABLE IF NOT EXISTS`.
- **Сессии**: токен — `crypto.randomBytes(32)`, хранится в таблице `sessions` с `expires_at`
  (+30 дней); пароли — `scrypt` (`salt:hash`), сравнение через `timingSafeEqual`.
- **x-ui/xray (VPN) остановлен и отключён в автозагрузке** — освободил порт 443.
  Вернуть: `systemctl enable --now x-ui` на сервере (но тогда 443 снова займёт xray и сайт ляжет).
- Email для Let's Encrypt — `LETSENCRYPT_EMAIL` из `agent-config.md` (`DEFAULT_EMAIL` в
  `/opt/nginx-proxy/docker-compose.yml`; в репозитории — плейсхолдер `__LETSENCRYPT_EMAIL__`).
- Порт 3000 на хост **не** проброшен — трафик идёт только через nginx-proxy (80/443).
- В git не коммитятся (см. `.gitignore`): `.pi/mcp-adapter.json`, `.pi/mcp.json`,
  **`agent-config.md`** (личные параметры окружения — IP/SSH/домен; агенты берут их оттуда).
- Git: `origin` → `git@github.com:AALunev/vibe-code-toDoList.git`, ветка `main`.