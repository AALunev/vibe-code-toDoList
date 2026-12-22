# Задача 002: Админ-панель

- **Статус:** done (2026-12-22)
- **Создана:** 2026-12-22
- **Приоритет:** средний

## 1. Цель
Дать системе администратора: управление пользователями (имя, пароль, статус админа)
через страницу `/admin` и API, при этом самый первый зарегистрированный пользователь
автоматически становится админом.

## 2. Контекст / текущее состояние
- **Backend** `apps/backend/src/server.js`: Express 4 + SQLite (`node:sqlite`).
  Таблица `users (id, username UNIQUE NOCASE, password_hash, created_at)` — **колонки
  admin нет**. Регистрация: `POST /api/auth/register` (201 `{token, user:{id, username}}`),
  вход: `POST /api/auth/login`. Сессии — Bearer-токен в таблице `sessions`. Миддлвар
  `requireAuth` ставит `req.user = {id, username}`. Миграции при старте уже есть
  (паттерн: `PRAGMA table_info` + `ALTER TABLE` в транзакции — см. миграция `user_id` у todos).
  Пароли: `apps/backend/src/security.js` (`hashPassword`, `verifyPassword`, `USERNAME_RE`).
- **Frontend** `apps/frontend/src`: Vue 3 без роутера — `main.js` монтирует `App.vue`,
  внутри переключение `AuthView` ↔ список задач. API-клиент `apps/frontend/src/api.js`
  (`request` с Bearer, колбэк на 401). Токен в `localStorage` (`vue-todo:token`).
- **SPA-раздача:** в проде backend (`PUBLIC_DIR`) отдаёт `index.html` на **любой** GET
  не-/api путь → `https://.../admin` уже откроет SPA, роутер не нужен (допущение ниже).
- **Тесты:** Jest в `apps/backend` (e2e поднимают реальный сервер, `PORT=0`, временная БД;
  принцип — `docs/testing.md`). Существующие e2e: `tests/e2e/auth.test.js`, `todos.test.js`.

## 3. Требования

### Функциональные
- FR1. Самый **первый** зарегистрированный пользователь получает `is_admin = 1`;
  все последующие — `0`.
- FR2. `GET /api/admin/users` — список пользователей `{id, username, is_admin, created_at}`;
  только для админа (иначе 401 без токена / 403 без статуса).
- FR3. `PATCH /api/admin/users/:id` — изменение `username` и/или `password` и/или
  `is_admin`; только для админа.
  - `username`: валидируется `USERNAME_RE` (3–32, `[a-zA-Z0-9_.-]`), уникальность
    (case-insensitive) → 409 при занятости;
  - `password`: ≥ 6 символов, хешируется `hashPassword`;
  - `is_admin`: boolean;
  - 404 — пользователь не найден; 400 — невалидные поля;
  - ответ: `{id, username, is_admin}` (без хеша).
- FR4. `/api/auth/me`, ответ register/login содержат `is_admin` — фронтенд по нему
  показывает кнопку и доступ к `/admin`.
- FR5. UI: если `user.is_admin`, сверху списка задач кнопка **«Перейти в админ
  панель»** → переход на `/admin`.
- FR6. Страница `/admin` (только для админа, иначе «нет доступа» + ссылка назад):
  список пользователей; клик по пользователю открывает **карточку** с редактированием
  имени, пароля и переключателем статуса админа.
- FR7. Не-админ, заходящий на `/admin` напрямую, не видит данных (API отдаст 403).

### Нефункциональные
- NFR1. Без новых npm-зависимостей (паттерн проекта; роутер не вводим — см. §10).
- NFR2. Все изменения полей валидируются на бэкенде; фронтенд — convenience.

## 4. План реализации

Порядок шагов: сначала backend (БД → API) → тесты → frontend.

| Файл | Изменение |
|------|-----------|
| `apps/backend/src/server.js` | Миграция: `ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0` (паттерн существующей миграции, идемпотентно) + **назначение первого админа на существующей БД**: если нет ни одного админа и есть пользователь `username = 'Alexander'` (NOCASE) → `is_admin = 1`; если Alexander нет — самый старый по id. Регистрация: `is_admin = (SELECT COUNT(*) FROM users) == 0` до вставки (в рамках обработчика; гонка двух одновременных регистраций — см. §8). `SELECT` пользователей и `me`/login/register возвращают `is_admin`. Миддлвар `requireAdmin` (после `requireAuth`: 401/403). Эндпоинты `GET /api/admin/users`, `PATCH /api/admin/users/:id` (внутри `app.use('/api/admin', requireAuth, requireAdmin)`). Защита от «последнего админа»: снижение `is_admin` у единственного админа с `is_admin=1` → 400 (допущение). |
| `apps/backend/tests/helpers/api.js` | Добавить `adminListUsers(token)`, `adminUpdateUser(id, patch, token)`. |
| `apps/backend/tests/e2e/admin.test.js` | Новый e2e-файл, сценарии из §6.1. |
| `apps/frontend/src/api.js` | `adminUsers: () => request('/admin/users')`, `adminUpdateUser: (id, patch) => request('/admin/users/'+id, {method:'PATCH', body: ...})`. |
| `apps/frontend/src/App.vue` | Хранить `user.is_admin`; кнопка «Перейти в админ панель» в header (при `user.is_admin`); в `onMounted` при `location.pathname === '/admin'` показывать `AdminView` вместо списка задач (и `popstate`-обработчик для кнопки «назад»). |
| `apps/frontend/src/AdminView.vue` | Новый компонент: список пользователей (`api.adminUsers()`), клик → карточка редактирования (username, новый пароль, checkbox «админ»), сохранение через `api.adminUpdateUser`, ошибки в том же стиле, что `error` в `App.vue`; кнопка «← К задачам». Не-админу — «Нет доступа». |

## 5. Данные и API

- Таблица `users`: новая колонка `is_admin INTEGER NOT NULL DEFAULT 0` (миграция при старте).
- `POST /api/auth/register` → 201 `{token, user:{id, username, is_admin}}` (первый → `true`).
- `POST /api/auth/login` → 200 `{token, user:{id, username, is_admin}}`.
- `GET /api/auth/me` → `{id, username, is_admin}`.
- `GET /api/admin/users` (Bearer, admin) → 200 `[{id, username, is_admin, created_at}]`;
  401 без токена; 403 не-админ.
- `PATCH /api/admin/users/:id` (Bearer, admin) → тело `{username?, password?, is_admin?}`
  → 200 `{id, username, is_admin}`; 400 (невалидно / «последний админ»), 404, 409 (имя занято),
  401/403 как выше.

## 6. Тест-сценарии и критерии приёмки

### 6.1. Тест-сценарии (что должно быть протестировано)

| # | Сценарий | Ожидаемый результат | Файл теста |
|---|----------|---------------------|------------|
| 1 | Первый пользователь регистрируется | `user.is_admin === true` | `tests/e2e/admin.test.js` |
| 2 | Второй пользователь регистрируется | `user.is_admin === false` | `tests/e2e/admin.test.js` |
| 3 | `/api/auth/me` админа | содержит `is_admin: true` | `tests/e2e/admin.test.js` |
| 4 | `GET /api/admin/users` без токена | 401 | `tests/e2e/admin.test.js` |
| 5 | `GET /api/admin/users` обычным пользователем | 403 | `tests/e2e/admin.test.js` |
| 6 | `GET /api/admin/users` админом | 200, список содержит всех, без `password_hash` | `tests/e2e/admin.test.js` |
| 7 | `PATCH` username админом | 200, новое имя; вход по новому имени работает | `tests/e2e/admin.test.js` |
| 8 | `PATCH` username невалидный / занятый | 400 / 409 | `tests/e2e/admin.test.js` |
| 9 | `PATCH` password админом | 200; старый пароль → 401, новый → 200 | `tests/e2e/admin.test.js` |
| 10 | `PATCH` password короткий | 400 | `tests/e2e/admin.test.js` |
| 11 | `PATCH is_admin:true` обычному юзеру | 200; он получает доступ к `/api/admin/users` | `tests/e2e/admin.test.js` |
| 12 | Снижение `is_admin` у единственного админа | 400 | `tests/e2e/admin.test.js` |
| 13 | `PATCH` чужого/несуществующего id | 404 | `tests/e2e/admin.test.js` |
| 14 | UI: кнопка у админа, страница /admin, карточка | проверить вручную (браузер) | — (см. §7) |

### 6.2. Критерии приёмки
- [x] Все тест-сценарии из §6.1 покрыты и `npm test` — зелёный (61 тест, 4 suites)
- [x] Первый зарегистрированный юзер — админ (e2e №1–2)
- [x] Не-админ получает 403 на `/api/admin/*` (e2e №5, PATCH 403)
- [x] Смена имени/пароля/статуса работает и отражается на входе (e2e №7–11)
- [ ] В UI: кнопка «Перейти в админ панель» только у админа; `/admin` открывается, список
      и карточка работают — ручная проверка по §7 (браузер; сборка `npm run build` прошла,
      SPA-fallback на `/admin` проверен curl-ом: `<!doctype html>`)
- [x] Существующие тесты не сломаны (`npm test` целиком)

## 7. Шаги проверки

```bash
# 1. Тесты
npm test                      # из корня: все unit+e2e зелёные, включая admin.test.js

# 2. Ручная проверка UI (два терминала, без Docker):
npm run dev:backend           # :3001
npm run dev:frontend          # :5173
# браузер: зарегистрировать user1 → у него кнопка «Перейти в админ панель»;
# зарегистрировать user2 → кнопки нет, /admin → «Нет доступа»;
# user1: /admin → список, карточка → сменить имя user2 → войти как user2 с новым именем;
# сменить пароль user2 → войти с новым паролем; дать user2 статус админа → у него кнопка.

# 3. «Как в проде» (опционально):
npm run build
PORT=3002 DB_PATH=apps/backend/data/prod-check.db PUBLIC_DIR=apps/frontend/dist node apps/backend/src/server.js
# curl -s http://localhost:3002/admin | head -1   → <!doctype html> (SPA-fallback)
```

## 8. Риски и краевые случаи
- **Гонка первой регистрации:** два одновременных запроса на пустую БД могут оба увидеть
  `COUNT=0`. Риск минимален (первый юзер в проде уже существует); если нужна строгость —
  вставлять в транзакции и проверять `COUNT` внутри (допущение: достаточно простой проверки).
- **Смена своего имени/пароля админом:** сессия по токену остаётся валидной — ок.
- **Смена username на существующий (регистр не важен):** UNIQUE NOCASE → 409.
- **Пароль в списке пользователей не отдаём никогда** — только `{id, username, is_admin, created_at}`.
- **Роутинг без роутера:** `/admin` обрабатывается по `location.pathname`; после перехода
  нужна кнопка «назад» с `history.pushState` (без перезагрузки).

## 9. Вне области задачи
- Управление чужими задачами пользователей (админ не видит/не правит todos).
- Удаление пользователей, аудит-лог, роли кроме admin/non-admin.
- Введение vue-router (pathname-проверка достаточна для одной страницы).
- Ручное назначение админа через SQL (решено миграцией, см. §10).

## 10. Допущения и открытые вопросы
- (допущение) Роутер не вводим: `/admin` определяется по `location.pathname`, SPA-fallback
  бэкенда уже это поддерживает.
- (допущение) Нельзя снять админа с единственного админа (400), иначе — 200.
- (решено 22.12.2026, пользователь) На проде первым админом становится пользователь
  **`Alexander`**: идемпотентная миграция при старте — «если нет ни одного админа и есть
  user `Alexander` → `is_admin = 1`»; если Alexander в БД нет — fallback на самого старого
  по id. Остальные допущения (§8, «последний админ», self-change, без роутера) — приняты.
- (допущение) Админ может менять свой собственный username/пароль/статус без ограничений
  (кроме «последний админ»).