# Проект — Todo

## Архитектура

Минималистичное Todo-приложение **с серверной частью и аутентификацией**: регистрация/вход
по логину+паролю, у каждого пользователя **свой** список задач. Монорепозиторий:

- **`apps/frontend/`** — Vue 3 (SFC, Composition API) + Vite 6 + Tailwind CSS 4. Статический SPA,
  **без роутера**: страницы (`/`, `/admin`, `/account`) определяются по `location.pathname`,
  `history.pushState` + `popstate`.
- **`apps/backend/`** — Node.js + Express 4 + **SQLite** (встроенный `node:sqlite`, без нативных
  зависимостей). REST API `/api/*`. Требуется **Node ≥ 23.4** (локально v26, в образе `node:24-alpine`).
  В проде один Express раздаёт `/api/*` и статику из `PUBLIC_DIR` (SPA-fallback на index.html).

## БД и миграции

- SQLite через `node:sqlite` (`DatabaseSync`), ничего компилировать не нужно.
- Таблицы: `users (id, username UNIQUE NOCASE, password_hash, created_at, is_admin)`,
  `todos (id, text, done, created_at, user_id)`, `sessions (token, user_id, expires_at)`.
- Миграции при старте (`server.js`, идемпотентно, в транзакции): `ALTER TABLE` если колонки нет
  (`todos.user_id`, `users.is_admin`); создание таблиц — `CREATE TABLE IF NOT EXISTS`.
- **Первый админ**: при регистрации первый пользователь получает `is_admin=1` (`COUNT(*)==0`);
  на существующей БД миграция назначает админом `Alexander` (NOCASE), иначе — самого старого по id.
- Сессии: токен `crypto.randomBytes(32)`, TTL 30 дней; пароли — `crypto.scrypt` (`salt:hash`),
  сравнение через `timingSafeEqual` (`apps/backend/src/security.js`).
- Смена пароля (`/api/auth/change-password`): текущая сессия сохраняется, остальные удаляются.

## Функционал

- регистрация / вход / выход; токен на фронте в `localStorage` (`vue-todo:token`); при 401 — разлогин.
- задачи персональны: добавление (Enter/кнопка), выполнение (чекбокс), редактирование по двойному
  клику (Enter — сохранить, Esc — отмена), удаление (✕), фильтры «Все/Активные/Выполненные»,
  счётчик оставшихся, «Очистить выполненные»; опрос API каждые 5 секунд.
- **Админ-панель** (`/admin`, только для админа): кнопка «Перейти в админ панель» у админа;
  список пользователей; карточка редактирования (username, пароль, статус админа);
  нельзя снять админа с единственного админа (400).
- **Личный кабинет** (`/account`): username, счётчики задач (всего/осталось), смена пароля
  (старый + новый дважды; повтор проверяется на фронтенде).
- в `localStorage`: тёмная тема (`vue-todo:dark`), токен (`vue-todo:token`).
- API-контракты — см. `docs/api.md`.

## Текущее состояние

- **Прод развёрнут и проверен** (деплой 22.12.2026: задачи 002-админ-панель и 003-смена пароля,
  коммиты `052d90e`, `df12cfe`): `PROD_URL` → 200, HTTP→HTTPS 301; `/admin` и `/account` отдают
  SPA-fallback (200); на проде админ — пользователь **Alexander** (`is_admin=1`, миграция сработала).
- Контейнер на бою: `todolist` (образ `todolist-todolist`), внутри — Express на 3000 (`/api` + статика).
- Тесты: Jest, `apps/backend/tests/` (auth, todos, admin, security) — 71 тест, все зелёные.
  Подробнее — `docs/testing.md`.
- Git: `origin` → `git@github.com:AALunev/vibe-code-toDoList.git`, ветка `main`.
- В git не коммитятся: `.pi/mcp-adapter.json`, `.pi/mcp.json`, **`agent-config.md`**
  (личные параметры окружения — IP/SSH/домен; агенты берут их оттуда), `*.db*`, `.env`.