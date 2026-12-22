# Локальная разработка — БЕЗ Docker

⚠️ Docker локально **не запускаем**. Только нативный запуск JS. Два терминала из корня проекта:

```bash
# зависимости ставятся ОТДЕЛЬНО в каждом приложении (в корневом package.json их нет):
cd apps/backend  && npm install
cd ../frontend   && npm install

# дальше — два терминала из корня проекта:
npm run dev:backend    # Express + SQLite на http://localhost:3001 (node --watch)
npm run dev:frontend   # Vite с HMR на http://localhost:5173, проксирует /api → :3001
npm run build          # продакшн-сборка фронтенда → apps/frontend/dist
```

- Прокси `/api` в dev-режиме работает только когда запущен backend (порт 3001).
- Vite-dev отдаёт index.html и на `/admin`, `/account`, `/s/<token>` (SPA-fallback) — pathname-роутинг работает в dev.
- БД локально: `apps/backend/data/todos.db` (создаётся автоматически; в `.gitignore`,
  как и `*.db*`, `apps/backend/data/`, `.env`). На бою — docker-том.
- Остановка dev-серверов на Windows: найти PID по порту (`netstat -ano | grep -E ":(3001|5173)\s"`)
  и `taskkill //PID <pid> //T //F`.

## Проверка «как в проде» без Docker

```bash
npm run build
PORT=3002 DB_PATH=apps/backend/data/prod-check.db PUBLIC_DIR=apps/frontend/dist node apps/backend/src/server.js
curl -s http://localhost:3002/ | head -1        # <!doctype html> (SPA-fallback)
curl -s http://localhost:3002/api/health        # {"ok":true}
```

Express раздаёт и `/api`, и статику с SPA-fallback — так же, как в проде.