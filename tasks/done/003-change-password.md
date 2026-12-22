# Задача 003: Смена пароля (личный кабинет)

- **Статус:** done (2026-12-22)
- **Создана:** 2026-12-22
- **Приоритет:** средний
- **Источник:** черновик `tasks/change-passport.md` (опечатка: password)

## 1. Цель
Дать пользователю личный кабинет с его именем и количеством задач, а из него — смену
пароля (старый пароль + новый пароль дважды).

## 2. Контекст / текущее состояние
- **Backend** `apps/backend/src/server.js`: Express + SQLite. Пароли — `apps/backend/src/security.js`
  (`hashPassword`, `verifyPassword`, scrypt). Сессии — таблица `sessions (token, user_id,
  expires_at)`, токен Bearer; `requireAuth` → `req.user = {id, username}`. Эндпоинты auth:
  `POST /api/auth/register|login|logout`, `GET /api/auth/me`. Меню смены пароля **нет**.
- **Frontend** `apps/frontend/src`: Vue 3 **без роутера** — `App.vue` (переключение
  `AuthView` ↔ список задач), `api.js` (fetch + Bearer, колбэк 401 → разлогин). Задачи уже
  загружены в `App.vue` (`todos.value`) — счётчик можно брать оттуда.
- **SPA-раздача:** backend с `PUBLIC_DIR` отдаёт `index.html` на любой GET не-/api → путь
  `/account` откроет SPA без роутера (определяется по `location.pathname`, тот же приём,
  что запланирован для `/admin` в задаче 002).
- **Тесты:** Jest в `apps/backend`, e2e поднимают реальный сервер (`PORT=0`, временная БД);
  хелперы `tests/helpers/server.js`, `tests/helpers/api.js`; принцип — `docs/testing.md`.
  Существующий e2e auth: `tests/e2e/auth.test.js`.

## 3. Требования

### Функциональные
- FR1. UI: на главном экране (список задач) сверху ссылка/кнопка **«Личный кабинет»**
  (видна всем авторизованным) → переход на `/account`.
- FR2. Страница `/account`: текущий **username** и **количество задач** (всего; показать
  также «осталось» — полезнее, допущение).
- FR3. Кнопка **«Сменить пароль»** → форма: старый пароль, новый пароль, повтор нового
  пароля. Отправка на API; при успехе — сообщение об успехе, при ошибке — текст ошибки.
- FR4. API `POST /api/auth/change-password` (Bearer):
  тело `{currentPassword, newPassword}`;
  - нет/битый токен → 401;
  - `currentPassword` неверный → 401 (`error`);
  - `newPassword` < 6 символов или не строка → 400;
  - успех → 200 `{ok: true}`.
  Совпадение «новый = повтор» проверяется **на фронтенде** (на API передаётся один
  `newPassword`); повтор — только UI-валидация (допущение).
- FR5. После смены пароля: **текущая сессия остаётся валидной**, все **остальные** сессии
  этого пользователя удаляются (допущение — безопасный дефолт).
- FR6. Кнопка «Назад к задачам» на `/account` (`history.pushState`, без перезагрузки).

### Нефункциональные
- NFR1. Без новых npm-зависимостей (роутер не вводим).
- NFR2. Старый пароль проверяется `verifyPassword`; новый хешируется `hashPassword`.

## 4. План реализации

Порядок: backend → тесты → frontend.

| Файл | Изменение |
|------|-----------|
| `apps/backend/src/server.js` | Эндпоинт `POST /api/auth/change-password` внутри `requireAuth`: валидация полей (`currentPassword` строка, `newPassword` строка ≥ 6 — переиспользовать порог из register), `verifyPassword(currentPassword, user.password_hash)` → 401 иначе; `UPDATE users SET password_hash = hashPassword(newPassword) WHERE id = ?`; `DELETE FROM sessions WHERE user_id = ? AND token != ?` (текущий токен сохранить). Ответ 200 `{ok:true}`. Хелпер сессий `destroyOtherSessions(userId, currentToken)` рядом с `destroySession`. |
| `apps/backend/tests/helpers/api.js` | Добавить `changePassword(currentPassword, newPassword, token)`. |
| `apps/backend/tests/e2e/auth.test.js` | Новый `describe('смена пароля')` — сценарии §6.1 (или отдельный файл `change-password.test.js`, на выбор реализатора). |
| `apps/frontend/src/api.js` | `changePassword: (currentPassword, newPassword) => request('/auth/change-password', {method:'POST', body: JSON.stringify({currentPassword, newPassword})})`. |
| `apps/frontend/src/App.vue` | Кнопка «Личный кабинет» в header (рядом с=username/Выйти); в `onMounted` при `location.pathname === '/account'` показывать `AccountView` вместо списка; `popstate`-обработчик. |
| `apps/frontend/src/AccountView.vue` | Новый компонент: username, счётчик задач (пропсы из `App.vue`: `todos`), форма смены пароля (3 поля, клиентская проверка «новый == повтор» и ≥ 6), вызов `api.changePassword`, сообщение успех/ошибка в стиле `error` из `App.vue`, кнопка «← К задачам». |

## 5. Данные и API
- БД: без изменений схемы (`users.password_hash` уже есть).
- `POST /api/auth/change-password` (Bearer) → тело `{currentPassword, newPassword}` →
  200 `{ok:true}`; 400 (невалидный `newPassword`), 401 (нет токена / неверный старый пароль).

## 6. Тест-сценарии и критерии приёмки

### 6.1. Тест-сценарии (что должно быть протестировано)

| # | Сценарий | Ожидаемый результат | Файл теста |
|---|----------|---------------------|------------|
| 1 | Смена пароля без токена | 401 | `tests/e2e/auth.test.js` |
| 2 | Неверный `currentPassword` | 401 | `tests/e2e/auth.test.js` |
| 3 | `newPassword` короткий (<6) / не строка / отсутствует | 400 | `tests/e2e/auth.test.js` |
| 4 | Успешная смена | 200 `{ok:true}` | `tests/e2e/auth.test.js` |
| 5 | После смены: вход со старым паролем | 401 | `tests/e2e/auth.test.js` |
| 6 | После смены: вход с новым паролем | 200 + токен | `tests/e2e/auth.test.js` |
| 7 | После смены: текущая сессия жива (`me` старым токеном) | 200 | `tests/e2e/auth.test.js` |
| 8 | После смены: вторая (другая) сессия пользователя убита (`me` её токеном) | 401 | `tests/e2e/auth.test.js` |
| 9 | UI: ссылка «Личный кабинет», счётчик, форма, повтор пароля | проверить вручную (браузер) | — (§7) |

### 6.2. Критерии приёмки
- [x] Все тест-сценарии из §6.1 покрыты и `npm test` — зелёный (71/71)
- [x] Смена пароля работает end-to-end (e2e №4–7)
- [x] Неверный старый пароль / короткий новый отклоняются (e2e №2–3)
- [x] Другие сессии инвалидируются, текущая — нет (e2e №7–8)
- [x] UI по §7 проверен вручную: ссылка сверху, счётчик, форма с подтверждением
- [x] Существующие тесты не сломаны (`npm test` целиком)

## 7. Шаги проверки

```bash
# 1. Тесты
npm test                      # из корня: все unit+e2e зелёные

# 2. Ручная проверка UI (два терминала, без Docker):
npm run dev:backend           # :3001
npm run dev:frontend          # :5173
# браузер: войти → сверху «Личный кабинет» → /account: username + счётчик задач;
# сменить пароль (новый != повтор → сообщение; верные данные → успех);
# выйти и войти: старый пароль → отказ, новый → успех;
# открыть вторую вкладку/устройство со старой сессией → её запрос даёт 401 (разлогин).

# 3. «Как в проде» (опционально):
npm run build
PORT=3002 DB_PATH=apps/backend/data/prod-check.db PUBLIC_DIR=apps/frontend/dist node apps/backend/src/server.js
# curl -s http://localhost:3002/account | head -1  → <!doctype html> (SPA-fallback)
```

## 8. Риски и краевые случаи
- **Смена собственного пароля админом/любым юзером** — схема одна для всех, без ролей.
- **Одновременные вкладки**: инвалидация других сессий может разлогинить вторую вкладку —
  это осознанный безопасный дефолт (FR5), пользователь увидит 401-разлогин.
- **Пароль = старый пароль**: не запрещено (допущение) — технически валидная смена.
- **Роутинг без роутера**: `/account` по `location.pathname` + `pushState`; при ручном
  вводе URL работает благодаря SPA-fallback бэкенда (в dev — vite, проверить, что
  `/account` в dev тоже отдаёт index.html; если vite-dev не настроен на fallback —
  использовать hash-роутинг `/#/account` как допущение-фолбэк, проверить в §7).

## 9. Вне области задачи
- Смена username (это в задаче 002 для админа; личный кабинет — только просмотр имени).
- Сброс пароля по email / восстановление доступа.
- История сессий, «выйти на всех устройствах» отдельной кнопкой.
- Vue-router для всего приложения.

## 10. Допущения и открытые вопросы
- (допущение) Повтор нового пароля проверяется только на фронтенде; API принимает один `newPassword`.
- (допущение) После смены пароля текущая сессия сохраняется, остальные удаляются.
- (допущение) «Количество задач» = всего + осталось (счётчики уже есть во `App.vue`).
- (допущение) Страница `/account` как у `/admin` в задаче 002 — по `location.pathname`;
  если vite-dev не делает SPA-fallback, фолбэк — `/#/account` (требует проверки в §7).
- Открытых вопросов нет.