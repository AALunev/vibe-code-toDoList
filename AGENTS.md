# AGENTS.md — Todo (moonsoft.hopto.org)

## Кратко о проекте

Минималистичное Todo-приложение: **Vue 3** (SFC, Composition API) + **Vite 6** + **Tailwind CSS 4**.
Сборка — статический SPA, раздаётся через nginx в Docker-контейнере.

**Функционал:**
- добавление задач (Enter / кнопка), отметка о выполнении (чекбокс, зачёркивание)
- редактирование по двойному клику (Enter — сохранить, Esc — отмена)
- удаление задачи (кнопка ✕ при наведении)
- фильтры «Все / Активные / Выполненные», счётчик оставшихся
- «Очистить выполненные»
- тёмная тема (переключатель ☀️/🌙, класс `.dark` на `<html>`)
- сохранение задач и темы в `localStorage` (`vue-todo:items`, `vue-todo:dark`)

## Где запущен

- **URL:** https://moonsoft.hopto.org (домен hopto.org указывает на сервер `193.162.143.87`)
- **Сервер:** Ubuntu 24.04, Docker; SSH: `ssh -i ~/.ssh/id_ed25519 -p 313 root@193.162.143.87`
  (в проекте настроен MCP-сервер `ssh-mcp` в `.pi/mcp.json` — инструменты `ssh-mcp_*` для команд и SFTP)
- **Схема:**
  - `/opt/nginx-proxy` — `nginxproxy/nginx-proxy` (порты 80/443) + `nginxproxy/acme-companion`
    (сертификат Let's Encrypt, автопродление). Конфиг продублирован в репозитории: `deploy/nginx-proxy/docker-compose.yml`
  - `/opt/todolist` — приложение, `docker compose` (образ `todolist-todolist`, контейнер `todolist`, nginx внутри слушает 3000)
  - общая внешняя docker-сеть `proxy`; маршрутизация через `VIRTUAL_HOST` / `VIRTUAL_PORT` / `LETSENCRYPT_HOST`
  - автозапуск: контейнеры `restart: unless-stopped`, Docker-сервис enabled — всё стартует вместе с сервером
- **HTTP → HTTPS:** 301-редирект делает nginx-proxy

## Локальная разработка

```bash
npm install
npm run dev        # http://localhost:5173, HMR (изменения в src/ применяются на лету)
npm run build      # продакшн-сборка в dist/
```

Структура: `src/App.vue` (всё приложение), `src/main.js`, `src/style.css`, `index.html`, `vite.config.js`.

## Как обновлять на сервере

Из корня проекта (Windows):

```powershell
powershell -ExecutionPolicy Bypass -File deploy.ps1
```

Скрипт: загружает текущие исходники с ПК в `/opt/todolist` → `docker compose up -d --build` → проверяет ответ.
После деплоя проверь: `curl -s -o /dev/null -w "%{http_code}" https://moonsoft.hopto.org/` → ожидается `200`.

Ручное управление на сервере:

```bash
cd /opt/todolist
docker compose up -d --build     # пересобрать и перезапустить
docker compose logs -f           # логи приложения
docker logs nginx-proxy          # логи прокси
docker logs acme-companion       # логи сертификата (Let's Encrypt)
cd /opt/nginx-proxy && docker compose up -d   # прокси-стек
```

## Важные нюансы

- **x-ui/xray (VPN) остановлен и отключён в автозагрузке** — освободил порт 443.
  Вернуть: `systemctl enable --now x-ui` на сервере (но тогда 443 снова займёт xray и сайт ляжет).
- Email для Let's Encrypt — заглушка `admin@moonsoft.hopto.org` (`DEFAULT_EMAIL` в `/opt/nginx-proxy/docker-compose.yml`).
- Порт 3000 на хост **не** проброшен — трафик идёт только через nginx-proxy (80/443).
- `.pi/mcp-adapter.json` — служебный файл Pi, в git не коммитится (см. `.gitignore`).
- Git: `origin` → `git@github.com:AALunev/vibe-code-toDoList.git`, ветка `main`.