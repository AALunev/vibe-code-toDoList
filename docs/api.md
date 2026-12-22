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
| GET      | `/api/todos`               | — (Bearer)      | массив своих задач; 401 без токена |
| POST     | `/api/todos`               | `{text}` (Bearer) | 201, задача     |
| PATCH    | `/api/todos/:id`           | `{text?, done?}` (Bearer) | задача; чужой id → 404 |
| DELETE   | `/api/todos/:id`           | — (Bearer)      | 204              |
| DELETE   | `/api/todos/done`          | — (Bearer)      | `{deleted:n}`    |
| GET      | `/api/admin/users`         | — (Bearer, admin) | 200 `[{id, username, is_admin, created_at}]`; 401 без токена; 403 не-админ |
| PATCH    | `/api/admin/users/:id`     | `{username?, password?, is_admin?}` (Bearer, admin) | 200 `{id, username, is_admin}`; 400 (невалидно / «последний админ»), 404, 409 (имя занято), 401/403 |

Админ-эндпоинты обёрнуты в `requireAuth` + `requireAdmin` (`app.use('/api/admin', ...)`).
Пароль/`password_hash` никогда не отдаётся в ответах.