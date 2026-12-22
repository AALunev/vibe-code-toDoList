# Деплой и прод

## Параметры окружения

Домен, IP, SSH-доступ, email Let's Encrypt — в файле **`agent-config.md`** (локальный,
в `.gitignore`, в репозитории не хранится). Отсюда берём `PROD_URL`, `SSH_HOST/SSH_PORT/SSH_USER/SSH_KEY`,
`LETSENCRYPT_EMAIL`, `DOMAIN`. В проекте настроен MCP-сервер `ssh-mcp` в локальном `.pi/mcp.json`
(те же параметры; инструменты `ssh-mcp_*` для команд и SFTP).

## Схема прода

- **Сервер:** Ubuntu 24.04, Docker.
- `/opt/nginx-proxy` — `nginxproxy/nginx-proxy` (порты 80/443) + `nginxproxy/acme-companion`
  (сертификат Let's Encrypt, автопродление). Конфиг продублирован в репозитории:
  `deploy/nginx-proxy/docker-compose.yml`. HTTP→HTTPS: 301-редирект делает nginx-proxy.
- `/opt/todolist` — приложение, `docker compose`. **ОДИН образ** (multi-stage Dockerfile):
  внутри контейнера один Express (порт 3000) раздаёт `/api/*` из backend и всё остальное —
  собранный фронтенд из `/app/public` (SPA-fallback на index.html). Отдельного nginx в контейнере НЕТ.
- SQLite в docker-томе: `todo-data:/data`, `DB_PATH=/data/todos.db` — данные переживают пересборку образа.
- Общая внешняя docker-сеть `proxy`; маршрутизация через `VIRTUAL_HOST` / `VIRTUAL_PORT` / `LETSENCRYPT_HOST`.
- Автозапуск: контейнеры `restart: unless-stopped`, Docker-сервис enabled.
- Порт 3000 на хост **не** проброшен — трафик идёт только через nginx-proxy (80/443).
- **x-ui/xray (VPN) остановлен и отключён в автозагрузке** — освободил порт 443.
  Вернуть: `systemctl enable --now x-ui` на сервере (но тогда 443 снова займёт xray и сайт ляжет).
- Email для Let's Encrypt — `LETSENCRYPT_EMAIL` из `agent-config.md` (`DEFAULT_EMAIL` в
  `/opt/nginx-proxy/docker-compose.yml`; в репозитории — плейсхолдер `__LETSENCRYPT_EMAIL__`).

## Деплой

Из корня проекта (Windows):

```powershell
powershell -ExecutionPolicy Bypass -File deploy.ps1
```

Скрипт: загружает `apps/` + корневые файлы (`package.json`, `Dockerfile`, `docker-compose.yml`,
`.dockerignore`) в `/opt/todolist` → `docker compose up -d --build` → проверяет ответ сайта и
`/api/health`. После деплоя проверь:
`curl -s -o /dev/null -w "%{http_code}" <PROD_URL из agent-config.md>/` → ожидается `200`.

⚠️ `deploy.ps1` должен храниться в кодировке **UTF-8 с BOM** — PowerShell 5.1 читает `.ps1` без BOM
как ANSI и ломается на кириллице. Если файл перезаписали без BOM, перекондируйте:
`powershell -NoProfile -Command '$c = Get-Content -Raw -Encoding UTF8 deploy.ps1; [System.IO.File]::WriteAllText((Resolve-Path deploy.ps1).Path, $c, (New-Object System.Text.UTF8Encoding $true))'`

## Ручное управление на сервере

```bash
cd /opt/todolist
docker compose up -d --build     # пересобрать и перезапустить
docker compose logs -f           # логи приложения
docker volume inspect todolist_todo-data   # где лежит SQLite-том
docker logs nginx-proxy          # логи прокси
docker logs acme-companion       # логи сертификата (Let's Encrypt)
cd /opt/nginx-proxy && docker compose up -d   # прокси-стек
```

Проверка БД прода: `docker exec todolist node -e "const {DatabaseSync}=require('node:sqlite'); ..."`.