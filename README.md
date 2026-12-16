# Todo — список задач

Минималистичное приложение «Список задач» на **Vue 3** (SFC), **Vite** и **Tailwind CSS v4**.
Стандартный подход Vue: Single-File Components, Composition API, горячая замена модулей (HMR).

## Возможности

- ➕ **Добавление задач** — введите текст и нажмите «Добавить» (или Enter)
- ✅ **Отметка о выполнении** — чекбокс переводит задачу в выполненные (зачёркивается)
- ✏️ **Редактирование** — двойной клик по тексту задачи; Enter — сохранить, Esc — отменить
- 🗑 **Удаление** — кнопка ✕ появляется при наведении на задачу
- 🔍 **Фильтры** — «Все», «Активные», «Выполненные»
- 🧹 **Очистка выполненных** — кнопка «Очистить выполненные»
- 🌙 **Тёмная тема** — переключатель ☀️/🌙 в шапке
- 💾 **Сохранение** — задачи и выбранная тема хранятся в `localStorage` (`vue-todo:items`, `vue-todo:dark`)

## Технологии

| Компонент    | Использование |
|--------------|---------------|
| Vue 3        | npm, Composition API (`ref`, `computed`, `watch`), SFC |
| Vite 6       | dev-сервер с HMR, сборка |
| Tailwind CSS 4 | плагин `@tailwindcss/vite`, тёмная тема через класс `dark` |
| Хранение     | `localStorage` |

## Запуск

```bash
npm install
npm run dev        # dev-сервер с HMR: http://localhost:5173 (host: true — доступен и из LAN)
npm run build      # продакшн-сборка в dist/
npm run preview    # локальный просмотр сборки
```

Изменения в `src/` применяются мгновенно без перезагрузки страницы (HMR).

## Деплой на сервер

Проект работает через **docker compose** и выходит в интернет по адресу
**https://moonsoft.hopto.org** (домен указывает на 193.162.143.87).

Схема на сервере:

- `/opt/nginx-proxy` — стек `nginxproxy/nginx-proxy` + `nginxproxy/acme-companion`
  (реверс-прокси и выпуск/продление сертификата Let's Encrypt), слушает 80/443
- `/opt/todolist` — приложение (контейнер `todolist`, nginx внутри слушает 3000)
- обе части в общей внешней docker-сети `proxy`; маршрутизация через
  переменные `VIRTUAL_HOST` / `VIRTUAL_PORT` / `LETSENCRYPT_HOST`
- контейнеры с `restart: unless-stopped`, Docker в автозапуске — всё стартует вместе с сервером

Деплой с рабочей машины (из корня проекта):

```powershell
powershell -ExecutionPolicy Bypass -File deploy.ps1
```

Скрипт загружает текущие исходники на сервер, пересобирает образ через
docker compose и пересоздаёт контейнер. Сертификат обновляется автоматически.

Конфиг прокси сохранён в репозитории: `deploy/nginx-proxy/docker-compose.yml`
(на сервере — `/opt/nginx-proxy/docker-compose.yml`).

> VPN-сервис x-ui на сервере остановлен и отключён в автозагрузке (освободил порт 443).
> Вернуть: `systemctl enable --now x-ui` на сервере.

## Структура проекта

```
.
├── index.html          # точка входа, монтирует #app
├── vite.config.js      # плагины vue + tailwindcss, host: true
└── src/
    ├── main.js         # создание приложения Vue
    ├── App.vue         # всё приложение (разметка + логика)
    └── style.css       # @import "tailwindcss" + вариант dark-темы
```