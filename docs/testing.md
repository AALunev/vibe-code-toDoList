# Тестирование (Jest): как запускать и как писать

В проекте настроен **Jest** в `apps/backend`. Тесты делятся на два типа:

- **e2e** (`apps/backend/tests/e2e/`) — поднимают **реальный серверный процесс**
  (`node src/server.js`, случайный свободный порт `PORT=0`, временная SQLite в
  `tests/tmp/`) и общаются с ним по HTTP через `fetch`. Это честный end-to-end:
  маршрутизация, БД, сессии и логика работают как в проде.
- **unit** (`apps/backend/tests/unit/`) — чистая логика без БД и сети
  (например, `src/security.js`: хеширование паролей, валидация username).

## Как запускать

Из корня проекта (Windows, PowerShell):

```bash
npm test            # все тесты (unit + e2e)
npm run test:unit   # только unit
npm run test:e2e    # только e2e
```

Или из `apps/backend`:

```bash
npm test            # всё
npm run test:unit
npm run test:e2e
npx jest tests/e2e/auth.test.js    # один файл
```

⚠️ ESM-тесты требуют флаг `--experimental-vm-modules` — он уже зашит в скриптах
`package.json`, вручную его добавлять не нужно. Конфиг: `apps/backend/jest.config.cjs`
(`testTimeout: 15000` — e2e поднимают реальный процесс).

Зависимости ставятся отдельно: `cd apps/backend && npm install` (jest — devDependency).

## Структура

```
apps/backend/
├── jest.config.cjs
├── src/security.js        # вынесенная логика паролей/username (тестируемая)
├── src/sharing.js         # чистая логика шаринга: generateShareToken, isValidShareMode
└── tests/
    ├── helpers/
    │   ├── server.js      # startServer()/stopServer(): реальный процесс, PORT=0, временная БД
    │   └── api.js         # createApi(port): fetch-обёртка (register/login/todos/lists/share/...)
    ├── e2e/
    │   ├── auth.test.js   # регистрация, вход, сессии, logout
    │   ├── todos.test.js  # создание задач, отметка done, изоляция пользователей, удаление
    │   ├── admin.test.js  # админ-панель: список/редактирование юзеров, защита последнего админа
    │   ├── lists.test.js  # CRUD списков, бэкфилл «Мои задачи», запрет удаления единственного, list_id у задач
    │   └── share.test.js  # создание/режим/refresh/отзыв шаринга, 409, публичный доступ, 403 в view, 404
    └── unit/
        ├── security.test.js
        └── sharing.test.js  # токены/валидация режимов
```

Текущее состояние: **105 тестов** (e2e + unit), все зелёные — прогоняйте `npm test`
перед сдачей любого функционала.

## По какому принципу создавать тесты

1. **Новый функционал → сразу тест.** Каждый новый функционал сопровождается e2e-тестом
   (а если есть выносимая чистая логика — ещё и unit). Тесты пишутся вместе с кодом,
   в том числе агентами (скиллы `task-creator` фиксирует тест-сценарии в ТЗ,
   `task-solver` реализует их и прогоняет весь набор перед сдачей).
2. **e2e — по пользовательским сценариям через API.** Один файл = одна область
   (например, `auth`, `todos`). Каждый файл поднимает свой сервер в `beforeAll`
   и останавливает в `afterAll`:

   ```js
   import { startServer, stopServer } from '../helpers/server.js'
   import { createApi } from '../helpers/api.js'

   let server, api
   beforeAll(async () => { server = await startServer(); api = createApi(server.port) })
   afterAll(async () => { await stopServer(server) })

   test('создание задачи → 201, done=false', async () => {
     const { data } = await api.register('user1', 'password1')
     const { status, data: todo } = await api.createTodo('купить milk', data.token)
     expect(status).toBe(201)
     expect(todo.done).toBe(false)
   })
   ```

3. **Каждый endpoint покрыт позитивом и негативом:** успешный код + валидные ошибки
   (400/401/404/409), как в существующих тестах.
4. **Unit — только для чистой логики без IO.** Если для тестируемости нужно вынести
   код из `server.js` в отдельный модуль (как сделано с `security.js`) — выноси,
   сервер должен импортировать его.
5. **Не менять прод-поведение ради тестов.** Разрешены только безобидные tweak'и
   (например, `PORT=0` для случайного порта — уже сделано в `server.js`).
6. **Тесты независимы:** своя временная БД на файл, никаких общих данных;
   после прогона в `tests/tmp/` могут оставаться .db-файлы — они в `.gitignore`.
7. **Перед сдачей любого функционала — полный прогон `npm test`;** сломанные тесты
   чинить (или обязательно уведомить пользователя, если починить не получается).