# Задача 001: Регистрация и авторизация пользователей — личный список задач

- **Статус:** done (реализовано, проверено локально и на проде — деплой 16.12.2026, коммит `ace7bea`)
- **Создана:** 2026-12-16
- **Приоритет:** высокий

## 1. Цель

Сейчас все задачи в одной общей таблице и видны всем. Нужна регистрация/вход, чтобы у каждого
пользователя был **свой** список задач, который он может вести (добавлять, выполнять, редактировать,
удалять), чужие задачи ему недоступны.

## 2. Контекст / текущее состояние (проверено в коде)

- **Backend:** `apps/backend/src/server.js` — один Express (ESM) + встроенный `node:sqlite`
  (`DatabaseSync`). Таблица `todos (id, text, done, created_at)` — **без поля пользователя**.
  Эндпоинты: `GET /api/health`, `GET/POST /api/todos`, `PATCH/DELETE /api/todos/:id`,
  `DELETE /api/todos/done` (зарегистрирован ДО `/:id`, иначе «done» съест параметр).
  Все запросы через prepared statements. Express раздаёт и `/api`, и статику из `PUBLIC_DIR` (SPA-fallback).
  Нет ни одной зависимости кроме `express`; принцип проекта — **без нативных зависимостей** (Node ≥ 23.4).
- **Frontend:** `apps/frontend/src/App.vue` — один компонент со всем UI (список, фильтры,
  счётчик, очистка выполненных, опрос API каждые 5 с, тема в `localStorage`).
  `apps/frontend/src/api.js` — обёртка над fetch: `list/create/update/remove/clearDone`,
  ошибки из `{error}` тела пробрасываются как `Error`.
- **Данные на проде:** том `todolist_todo-data` → `/data/todos.db`, есть реальные задачи без
  владельца (добавлены с 16.12.2026).
- Аутентификации нет: API открыт, задачи общие (см. `AGENTS.md`).

## 3. Требования

### Функциональные

- **FR1. Регистрация:** `POST /api/auth/register` с `{username, password}` → создаёт пользователя,
  возвращает сессию (токен). Username уникален (case-insensitive). Валидация: username 3–32 символа
  `[a-zA-Z0-9_.-]`, пароль ≥ 6 символов. Ошибки: 400 (валидация), 409 (username занят).
- **FR2. Вход:** `POST /api/auth/login` с `{username, password}` → 200 + сессия; 401 при неверных
  данных (одинаковое сообщение, чтобы не различать «нет юзера» / «неверный пароль»).
- **FR3. Выход:** `POST /api/auth/logout` (по токену) → удаляет сессию, 204.
- **FR4. Текущий пользователь:** `GET /api/auth/me` → `{id, username}` (для восстановления UI после reload).
- **FR5. Задачи персональны:** все эндпоинты `/api/todos*` требуют валидную сессию
  (`Authorization: Bearer <token>`), иначе 401 `{error: "unauthorized"}`. Список, создание,
  PATCH, DELETE и очистка выполненных работают **только со своими** задачами (чужой id → 404).
- **FR6. UI:** форма входа/регистрации (переключатель), показ имени пользователя и кнопки «Выйти»;
  после reload сессия восстанавливается; при 401 на любом запросе — редирект на экран входа
  и очистка токена.
- **FR7. Старые задачи удаляются:** при миграции (однократно, вместе с `ALTER TABLE`) выполнить
  `DELETE FROM todos WHERE user_id IS NULL` — задачи без владельца не нужны (решение пользователя).

### Нефункциональные

- **NFR1.** Без нативных зависимостей: пароли — `crypto.scrypt` из `node:crypto` (соль случайная,
  формат `salt:hexhash`, сравнение через `timingSafeEqual`). Токены — `crypto.randomBytes(32).toString('hex')`.
- **NFR2.** Сессии живут в БД (таблица `sessions`), срок — 30 дней (`expires_at`), просроченные
  отсекаются при проверке. Сессия отзывается при logout.
- **NFR3.** Все SQL — только через prepared statements (как сейчас).
- **NFR4.** Опрос списка каждые 5 с (`POLL_MS` в App.vue) сохранить — полезен при нескольких
  устройствах у одного пользователя.

## 4. План реализации

| Файл | Изменение |
|------|-----------|
| `apps/backend/src/server.js` | Миграция: `users (id, username UNIQUE COLLATE NOCASE, password_hash, created_at)`, `sessions (token PK, user_id FK, expires_at)`; `ALTER TABLE todos ADD COLUMN user_id INTEGER` (идемпотентно через PRAGMA table_info); хелперы `hashPassword/verifyPassword`, `createSession/getSession/destroySession`; эндпоинты `/api/auth/*`; middleware `requireAuth`; все `stmts` для todos получают `WHERE user_id = ?` (list, get, insert, update, remove, clearDone — с проверкой владельца через JOIN/подзапрос, чужой id → 404) |
| `apps/backend/src/auth.js` (новый, опционально) | Если server.js разрастётся — вынести хелперы паролей/сессий. Допустимо и в одном файле (текущий стиль проекта) |
| `apps/frontend/src/api.js` | Хранить токен (модуль-переменная + `localStorage 'vue-todo:token'`), подставлять заголовок `Authorization: Bearer`; добавить `register/login/logout/me`; при 401 — событие/колбэк на разлогин |
| `apps/frontend/src/AuthView.vue` (новый) | Экран входа/регистрации: переключатель режимов, поля username/password, ошибки сервера (409/400/401), emit после успеха |
| `apps/frontend/src/App.vue` | Два состояния: «не авторизован» → `<AuthView>`, «авторизован» → текущий список; в шапке — username + «Выйти»; при 401 из api → очистить токен и показать AuthView; poll не запускать без сессии |
| `apps/frontend/src/main.js` | Без изменений (точка входа остаётся) — проверить при реализации |

Порядок миграции (FR7): `PRAGMA table_info('todos')` → если нет колонки `user_id`:
`ALTER TABLE todos ADD COLUMN user_id INTEGER REFERENCES users(id)` +
`DELETE FROM todos WHERE user_id IS NULL`, в одной транзакции.

**Порядок:** 1) БД + auth-эндпоинты (backend) → 2) middleware и персональные todos → 3) api.js +
AuthView + App.vue → 4) локальные проверки → 5) деплой.

## 5. Данные и API

**Таблицы:**

```sql
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,           -- "salt_hex:scrypt_hex"
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL               -- datetime('now', '+30 days')
);
-- миграция существующей БД (идемпотентно, через PRAGMA table_info('todos')):
ALTER TABLE todos ADD COLUMN user_id INTEGER REFERENCES users(id);
```

**Эндпоинты:**

| Метод | Путь | Тело | Ответ |
|-------|------|------|-------|
| POST | `/api/auth/register` | `{username, password}` | 201 `{token, user:{id,username}}`; 400/409 |
| POST | `/api/auth/login` | `{username, password}` | 200 `{token, user}`; 401 |
| POST | `/api/auth/logout` | — (Bearer) | 204 |
| GET | `/api/auth/me` | — (Bearer) | 200 `{id, username}`; 401 |
| всё остальное `/api/todos*` | — | как сейчас | то же + заголовок `Authorization`; 401 без/с чужой сессией |

## 6. Критерии приёмки

- [ ] Регистрация: `curl -s -X POST :3001/api/auth/register -H 'Content-Type: application/json' -d '{"username":"alice","password":"secret123"}'` → 201 с `token` и `user`.
- [ ] Дубль имени → 409; пустой/короткий пароль → 400; неверный пароль при входе → 401 с одинаковым текстом ошибки для несуществующего юзера.
- [ ] `/api/todos` **без** заголовка Authorization → 401 `{error:"unauthorized"}`.
- [ ] Пользователь A видит только свои задачи: добавить задачу у A и B, `GET /api/todos` под токенами A и B возвращают разные списки.
- [ ] A не может PATCH/DELETE задачу B (по id) → 404; `DELETE /api/todos/done` у A не трогает выполненные задачи B.
- [ ] Logout делает токен нерабочим (следующий запрос → 401); просроченная сессия → 401.
- [ ] UI: регистрация → список пуст и принадлежит юзеру; reload → список остаётся (сессия из localStorage); «Выйти» → экран входа; при истёкшей сессии любой запрос к API возвращает на экран входа.
- [ ] Старые задачи удалены: после старта с новой БД `SELECT count(*) FROM todos WHERE user_id IS NULL` → 0; на проде — до деплоя записать count задач в БД, после деплоя первый зарегистрированный пользователь видит **пустой** список.
- [ ] `npm run build` фронтенда проходит без ошибок; «как в проде» (`PUBLIC_DIR=... node server.js`) работает.

## 7. Шаги проверки

```bash
# локально, без Docker (см. AGENTS.md): терминал 1
npm run dev:backend
# терминал 2
npm run dev:frontend

# --- API ---
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3001/api/health        # 200
# регистрация
curl -s -X POST http://localhost:3001/api/auth/register \
  -H 'Content-Type: application/json' -d '{"username":"alice","password":"secret123"}'
# сохранить token из ответа, затем:
curl -s http://localhost:3001/api/todos                                          # 401
curl -s http://localhost:3001/api/todos -H "Authorization: Bearer <token>"       # []
curl -s -X POST http://localhost:3001/api/todos -H "Authorization: Bearer <token>" \
  -H 'Content-Type: application/json' -d '{"text":"моя задача"}'                 # 201, задача
# дубль
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:3001/api/auth/register \
  -H 'Content-Type: application/json' -d '{"username":"alice","password":"secret123"}'   # 409
# изоляция: повторить регистрацию для "bob", добавить задачу bob,
# GET /api/todos под токеном alice → не содержит задач bob
# логин/логаут
curl -s -X POST http://localhost:3001/api/auth/login -H 'Content-Type: application/json' \
  -d '{"username":"alice","password":"secret123"}'                               # 200 token
curl -s -X POST http://localhost:3001/api/auth/logout -H "Authorization: Bearer <token>"  # 204
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3001/api/todos \
  -H "Authorization: Bearer <token>"                                             # 401

# --- «как в проде» ---
cd apps/frontend && npm run build && cd ../..
PORT=3002 DB_PATH=/tmp/prod-test.db PUBLIC_DIR=apps/frontend/dist node apps/backend/src/server.js
# открыть http://localhost:3002 → экран входа; зарегистрироваться → CRUD работает

# --- проверка БД ---
# sqlite3 /tmp/prod-test.db "SELECT count(*) FROM todos WHERE user_id IS NULL"  # 0 (старые удалены миграцией)
```

## 8. Риски и краевые случаи

- **Существующая БД на проде:** `ALTER TABLE todos ADD COLUMN user_id` должен выполняться
  идемпотентно (проверка `PRAGMA table_info('todos')`), иначе перезапуск контейнера упадёт.
- **Удаление старых задач на проде необратимо** — сделать бэкап тома перед деплоем
  (`docker run --rm -v todolist_todo-data:/data -v ${PWD}:/backup alpine cp /data/todos.db /backup/`).
- **Регистрация «done» раньше `:id`** — не сломать: auth-роуты зарегистрировать до todos-роутов,
  порядок `DELETE /api/todos/done` до `DELETE /api/todos/:id` сохранить.
- **Timing-атака на пароль/токен** — `timingSafeEqual` для пароля; токены сравниваются по PK (SQLite), ок.
- **401-шторм при poll:** при истёкшей сессии каждые 5 с поллится 401 → нужно останавливать poll и разлогинивать один раз, а не спамить.
- **Username регистр:** `UNIQUE COLLATE NOCASE` + приведение при проверке, иначе «Alice»/«alice» оба в БД.
- **localStorage для токена** — XSS-риск принят (нет стороннего кода на странице); альтернатива — httpOnly-cookie, но это отдельная задача (CORS/домены).
- **Параллельные вкладки:** токен один на origin — OK.

## 9. Вне области задачи

- Email/подтверждение почты, восстановление пароля, смена пароля, 2FA.
- Роли (админ), удаление пользователей, профиль.
- httpOnly-cookie сессии, CSRF-защита (Bearer-заголовок её не требует).
- Rate-limit на логин/регистрацию (можно-followup).
- Миграция/архив старых задач (удаляются — FR7).
- Мобильная вёрстка/маршрутизация (vue-router) — одна страница с переключением состояний.

## 10. Допущения и открытые вопросы

- (допущение) Аутентификация: логин+пароль, без email; токен — случайная строка в БД (`sessions`),
  клиент хранит в `localStorage` (`vue-todo:token`), заголовок `Authorization: Bearer`.
- (допущение) Хэширование — `scrypt` из `node:crypto` (без bcrypt/native-модулей, как требует AGENTS.md).
- (допущение) Срок сессии 30 дней; «Запомнить меня» не делаем.
- (допущение) Старые задачи без владельца невидимы, но сохраняются в БД.
- (решение 2026-12-16, пользователь) Старые задачи (`user_id IS NULL`) **удаляются**, не мигрируются.
- (решение 2026-12-16, пользователь) Регистрация открыта всем.
- (решение 2026-12-16, пользователь) Минимальная длина пароля — 6 символов.
- Открытых вопросов нет; статус можно менять на approved.

## 11. Деплой

```powershell
powershell -ExecutionPolicy Bypass -File deploy.ps1
```

Миграция `ALTER TABLE` выполнится автоматически при старте контейнера (данные в томе
`todolist_todo-data` сохраняются). Пост-деплой проверки:

```bash
# PROD_URL — из agent-config.md (локальный файл, в git не хранится)
curl -s -o /dev/null -w "%{http_code}" "$PROD_URL/"                       # 200
curl -s "$PROD_URL/api/health"                                             # {"ok":true}
curl -s -o /dev/null -w "%{http_code}" "$PROD_URL/api/todos"               # 401 (было 200 со списком)
curl -s -X POST "$PROD_URL/api/auth/register" \
  -H 'Content-Type: application/json' -d '{"username":"test","password":"test123"}'   # 201
```

⚠️ Перед деплоем — бэкап SQLite-тома (старые задачи будут удалены миграцией, см. §8):
`docker run --rm -v todolist_todo-data:/data -v ${PWD}:/backup alpine cp /data/todos.db /backup/todos.db.bak`

⚠️ После деплоя старый публичный `GET /api/todos` станет 401 — ожидаемое поведение задачи.