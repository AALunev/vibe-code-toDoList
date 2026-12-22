# API

Backend: Express, порт **3001** локально / **3000** в docker. Аутентификация — Bearer-токен
в заголовке `Authorization`. Пароли — `crypto.scrypt`. Username: 3–32 символа
`[a-zA-Z0-9_.-]`, case-insensitive unique; пароль ≥ 6 символов.

| Метод    | Путь                       | Тело            | Ответ            |
|----------|----------------------------|-----------------|------------------|
| GET      | `/api/health`              | —               | `{ok:true}`      |
| POST     | `/api/auth/register`       | `{username, password}` | 201 `{token, user:{id, username, is_admin}}`; 400/409 |
| POST     | `/api/auth/login`          | `{username, password}` | 200 `{token, user:{id, username, is_admin}}`; 401 |
| POST     | `/api/auth/logout`         | — (Bearer)      | 204              |
| GET      | `/api/auth/me`             | — (Bearer)      | `{id, username, is_admin}` |
| POST     | `/api/auth/change-password`| `{currentPassword, newPassword}` (Bearer) | 200 `{ok:true}`; 400 (newPassword <6/не строка); 401 (нет/битый токен, неверный старый пароль). Текущая сессия жива, остальные удаляются |
| GET      | `/api/todos`               | `?list_id=` опц. (Bearer) | массив своих задач (с `list_id` в каждой); без фильтра — все свои; чужой/несуществующий `list_id` → 404 |
| POST     | `/api/todos`               | `{text, list_id?}` (Bearer) | 201, задача; без `list_id` → самый старый список пользователя; чужой `list_id` → 404 |
| PATCH    | `/api/todos/:id`           | `{text?, done?}` (Bearer) | задача; чужой id → 404 |
| DELETE   | `/api/todos/:id`           | — (Bearer)      | 204              |
| DELETE   | `/api/todos/done`          | — (Bearer)      | `{deleted:n}`    |
| GET      | `/api/lists`               | — (Bearer)      | массив своих списков `[{id, name, created_at, share_token, share_mode}]` |
| POST     | `/api/lists`               | `{name}` (Bearer) | 201, список; 400 (имя вне 1–64 после trim; дубли имён допустимы) |
| PATCH    | `/api/lists/:id`           | `{name}` (Bearer) | список; 400/404 |
| DELETE   | `/api/lists/:id`           | — (Bearer)      | 204; удаляет список **вместе с задачами и шарингом**; 400 если это единственный список; 404 чужой |
| POST     | `/api/lists/:id/share`     | `{mode: 'view'\|'edit'}` (Bearer) | 200 `{share_token, share_mode, url: '/s/<token>'}`; 400 невалидный mode; 404; **409 если уже расшарен** |
| PATCH    | `/api/lists/:id/share`     | `{mode}` (Bearer) | 200 `{share_token, share_mode}` (токен тот же); 400; 404 (список или шаринг не создан) |
| DELETE   | `/api/lists/:id/share`     | — (Bearer)      | 204 (отзыв: `share_token=NULL`); 404 |
| POST     | `/api/lists/:id/share/refresh` | — (Bearer)  | 200 `{share_token, share_mode}` — новый токен (старая ссылка умрёт), режим сохраняется; 404 |
| GET      | `/api/share/:token`        | — (**без токена**) | `{list_name, owner_username, mode, todos:[{id,text,done,created_at}]}`; 404 недействительный/отозванный токен |
| POST     | `/api/share/:token/todos`  | `{text}` (**без токена**) | 201, задача; 403 в режиме `view`; 400 пустой текст; 404 |
| PATCH    | `/api/share/:token/todos/:id` | `{text?, done?}` (**без токена**) | задача; 403 в `view`; 400; 404 (чужой/не найден) |
| DELETE   | `/api/share/:token/todos/:id` | — (**без токена**) | 204; 403 в `view`; 404 |
| GET      | `/api/admin/users`         | — (Bearer, admin) | 200 `[{id, username, is_admin, created_at}]`; 401 без токена; 403 не-админ |
| PATCH    | `/api/admin/users/:id`     | `{username?, password?, is_admin?}` (Bearer, admin) | 200 `{id, username, is_admin}`; 400 (невалидно / «последний админ»), 404, 409 (имя занято), 401/403 |

Эндпоинты `lists` и share-мутации владельца обёрнуты в `requireAuth` (`app.use('/api/lists', ...)`);
админ-эндпоинты — `requireAuth` + `requireAdmin` (`app.use('/api/admin', ...)`).
**Публичные `/api/share/:token`** работают без авторизации: 404 на недействительный/отозванный
токен, 403 на мутации в режиме `view`; публичные задачи не содержат `list_id`/`user_id`.
Пароль/`password_hash` никогда не отдаётся в ответах.
Логика токена и режимов — `apps/backend/src/sharing.js` (`generateShareToken`, `isValidShareMode`).