# AGENTS.md — Todo (moonsoft.hopto.org)

## Кратко о проекте

Минималистичное Todo-приложение **с серверной частью и общей БД** (без аутентификации —
одна таблица задач на всех пользователей). Монорепозиторий:

- **`apps/frontend/`** — Vue 3 (SFC, Composition API) + Vite 6 + Tailwind CSS 4. Статический SPA.
- **`apps/backend/`** — Node.js + Express 4 + **SQLite** (встроенный `node:sqlite`, без нативных
  зависимостей). REST API `/api/todos`. Требуется **Node ≥ 23.4** (локально стоит v26).

**Функционал:**
- задачи хранятся **в БД** (таблица `todos`: id, text, done, created_at) и доступны всем
- добавление задач (Enter / кнопка), отметка о выполнении (чекбокс, зачёркивание)
- редактирование по двойному клику (Enter — сохранить, Esc — отмена)
- удаление задачи (кнопка ✕ при наведении), фильтры «Все / Активные / Выполненные»,
  счётчик оставшихся, «Очистить выполненные»
- список обновляется через опрос API каждые 5 секунд (multi-user)
- тёмная тема (☀️/🌙) — единственное, что живёт в `localStorage` (`vue-todo:dark`)

## API (backend, порт 3001 локально / 3000 в docker)

| Метод    | Путь               | Тело            | Ответ            |
|----------|--------------------|-----------------|------------------|
| GET      | `/api/health`      | —               | `{ok:true}`      |
| GET      | `/api/todos`       | —               | массив задач     |
| POST     | `/api/todos`       | `{text}`        | 201, задача      |
| PATCH    | `/api/todos/:id`   | `{text?, done?}`| задача           |
| DELETE   | `/api/todos/:id`   | —               | 204              |
| DELETE   | `/api/todos/done`  | —               | `{deleted:n}`    |

## Где запущен ( prod )

- **URL:** https://moonsoft.hopto.org (домен hopto.org указывает на сервер `193.162.143.87`)
- **Сервер:** Ubuntu 24.04, Docker; SSH: `ssh -i ~/.ssh/id_ed25519 -p 313 root@193.162.143.87`
  (в проекте настроен MCP-сервер `ssh-mcp` в `.pi/mcp.json` — инструменты `ssh-mcp_*` для команд и SFTP)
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
npm install            # в каждом приложении: cd apps/backend && npm install; cd ../frontend && npm install
npm run dev:backend    # Express + SQLite на http://localhost:3001 (node --watch)
npm run dev:frontend   # Vite с HMR на http://localhost:5173, проксирует /api → :3001
npm run build          # продакшн-сборка фронтенда → apps/frontend/dist
```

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
`curl -s -o /dev/null -w "%{http_code}" https://moonsoft.hopto.org/` → ожидается `200`.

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

## Важные нюансы

- **БД** — SQLite через встроенный `node:sqlite` (`DatabaseSync`). Ничего компилировать/ставить
  не нужно, но требуется Node ≥ 23.4 (локально v26, в образе `node:24-alpine`).
- **x-ui/xray (VPN) остановлен и отключён в автозагрузке** — освободил порт 443.
  Вернуть: `systemctl enable --now x-ui` на сервере (но тогда 443 снова займёт xray и сайт ляжет).
- Email для Let's Encrypt — заглушка `admin@moonsoft.hopto.org` (`DEFAULT_EMAIL` в `/opt/nginx-proxy/docker-compose.yml`).
- Порт 3000 на хост **не** проброшен — трафик идёт только через nginx-proxy (80/443).
- `.pi/mcp-adapter.json` — служебный файл Pi, в git не коммитится (см. `.gitignore`).
- Git: `origin` → `git@github.com:AALunev/vibe-code-toDoList.git`, ветка `main`.