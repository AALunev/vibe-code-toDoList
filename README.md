# Todo — список задач с серверной частью

Минималистичное приложение «Список задач»: задачи хранятся **в общей SQLite-базе**
(без аутентификации — одна таблица на всех), доступны через REST API.

- **Frontend:** Vue 3 (SFC, Composition API), Vite 6, Tailwind CSS 4 — `apps/frontend/`
- **Backend:** Node.js + Express + встроенный SQLite (`node:sqlite`) — `apps/backend/`

## Возможности

- ➕ **Добавление задач** — введите текст и нажмите «Добавить» (или Enter)
- ✅ **Отметка о выполнении** — чекбокс переводит задачу в выполненные (зачёркивается)
- ✏️ **Редактирование** — двойной клик по тексту; Enter — сохранить, Esc — отменить
- 🗑 **Удаление** — кнопка ✕ появляется при наведении
- 🔍 **Фильтры** — «Все», «Активные», «Выполненные»; 🧹 «Очистить выполненные»
- 🌙 **Тёмная тема** — переключатель ☀️/🌙 (хранится в `localStorage`)
- 👥 **Общий список** — задачи в БД, интерфейс обновляется опросом API каждые 5 секунд

## API

| Метод   | Путь              | Тело             |
|---------|-------------------|------------------|
| GET     | `/api/todos`      | —                |
| POST    | `/api/todos`      | `{ "text": "…" }`|
| PATCH   | `/api/todos/:id`  | `{ "text"?, "done"? }` |
| DELETE  | `/api/todos/:id`  | —                |
| DELETE  | `/api/todos/done` | — (очистить выполненные) |
| GET     | `/api/health`     | —                |

## Локальный запуск (без Docker, нативно)

Требуется **Node.js ≥ 23.4** (для встроенного `node:sqlite`).

```bash
cd apps/backend  && npm install
cd ../frontend   && npm install

# два терминала из корня проекта:
npm run dev:backend    # API на http://localhost:3001 (SQLite: apps/backend/data/todos.db)
npm run dev:frontend   # сайт на http://localhost:5173, /api проксируется на backend
```

SQLite-файл создаётся автоматически и добавлен в `.gitignore`.
На сервере база живёт в docker-томе `todo-data:/data`.

## Деплой на сервер

Проект работает через **docker compose** и выходит в интернет по домену из файла
`agent-config.md` (PROD_URL; файл локальный, в репозитории не хранится).

- Собирается **один образ** (multi-stage): внутри контейнера один Express слушает 3000 —
  запросы `/api/*` обрабатывает backend, всё остальное раздаётся как собранный фронтенд (SPA).
- SQLite подключена томом: `todo-data:/data` (`DB_PATH=/data/todos.db`) — данные переживают
  пересборку образа.
- `/opt/nginx-proxy` — реверс-прокси (`nginxproxy/nginx-proxy` + `acme-companion`, Let's Encrypt);
  маршрутизация через `VIRTUAL_HOST` / `VIRTUAL_PORT` / `LETSENCRYPT_HOST` в общей сети `proxy`.

Деплой с рабочей машины (из корня проекта):

```powershell
powershell -ExecutionPolicy Bypass -File deploy.ps1
```

Скрипт загружает исходники на сервер, пересобирает образ и пересоздаёт контейнер.

## Структура проекта

```
.
├── apps/
│   ├── backend/
│   │   ├── package.json         # express; node:sqlite (встроенный)
│   │   └── src/server.js        # REST API /api/*, SQLite, в проде — ещё и статика фронтенда
│   └── frontend/
│       ├── package.json         # vue, vite, tailwind
│       ├── index.html
│       ├── vite.config.js       # HMR + прокси /api → localhost:3001
│       └── src/
│           ├── main.js
│           ├── api.js           # клиент REST API
│           ├── App.vue          # всё приложение
│           └── style.css
├── Dockerfile                   # один образ: build фронтенда → runtime Express
├── docker-compose.yml           # контейнер + том todo-data для SQLite
└── deploy.ps1                   # деплой на сервер
```