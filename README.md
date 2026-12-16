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

Приложение собирается в Docker-образ (multi-stage: Node 20 → nginx) и слушает порт **3000**.
Контейнер запускается с `--restart unless-stopped`, Docker включён в автозапуск —
приложение стартует вместе с сервером.

```powershell
# с Windows (из корня проекта):
powershell -ExecutionPolicy Bypass -File deploy.ps1
```

Скрипт загружает текущие исходники на сервер (`/opt/todolist`), пересобирает образ
и пересоздаёт контейнер. После деплоя: http://193.162.143.87:3000

Ручное управление на сервере:

```bash
cd /opt/todolist
docker build -t todolist:latest .
docker rm -f todolist
docker run -d --name todolist --restart unless-stopped -p 3000:3000 todolist:latest
```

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