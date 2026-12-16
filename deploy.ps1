# deploy.ps1 — деплой Todo-приложения на удалённый сервер
# Запуск из корня проекта:  powershell -ExecutionPolicy Bypass -File deploy.ps1
# Что делает:
#   1. загружает текущие исходники с ПК на сервер в /opt/todolist
#   2. собирает ОДИН docker-образ на сервере (Express: /api + статика фронтенда)
#   3. пересоздаёт контейнер (порт 3000, том todo-data для SQLite, автоперезапуск)

$ErrorActionPreference = "Stop"

$SSH_HOST   = "193.162.143.87"
$SSH_PORT   = "313"
$SSH_USER   = "root"
$SSH_KEY    = Join-Path $env:USERPROFILE ".ssh\id_ed25519"
$REMOTE_DIR = "/opt/todolist"
$APP_NAME   = "todolist"
$DOMAIN     = "moonsoft.hopto.org"

$ProjectRoot = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }

function Invoke-Remote {
    param([string]$Command)
    Write-Host "  [remote] $Command"
    ssh -i $SSH_KEY -p $SSH_PORT -o StrictHostKeyChecking=accept-new "$SSH_USER@$SSH_HOST" $Command
    if ($LASTEXITCODE -ne 0) { throw "Удалённая команда завершилась с ошибкой: $Command" }
}

function Copy-ToServer {
    param([string[]]$LocalPaths)
    scp -r -i $SSH_KEY -P $SSH_PORT -o StrictHostKeyChecking=accept-new @LocalPaths "${SSH_USER}@${SSH_HOST}:${REMOTE_DIR}/"
    if ($LASTEXITCODE -ne 0) { throw "Не удалось загрузить файлы на сервер" }
}

Write-Host "== 1. Загрузка исходников с $ProjectRoot =="
Invoke-Remote "mkdir -p $REMOTE_DIR"
# Убираем старую структуру (одноуровневый фронтенд + nginx.conf) с прошлого деплоя
Invoke-Remote "cd $REMOTE_DIR && rm -rf src nginx.conf index.html vite.config.js package-lock.json"

$files = @(
    "package.json", "Dockerfile", ".dockerignore", "docker-compose.yml"
) | ForEach-Object { Join-Path $ProjectRoot $_ }

foreach ($f in $files) {
    if (-not (Test-Path $f)) { throw "Нет файла: $f" }
}
Copy-ToServer $files
Copy-ToServer @( (Join-Path $ProjectRoot "apps") )
Write-Host "  Исходники загружены."

Write-Host "== 2. Сборка образа и запуск на сервере (docker compose) =="
Invoke-Remote "docker rm -f $APP_NAME 2>/dev/null || true"
Invoke-Remote "cd $REMOTE_DIR && docker compose up -d --build"
Invoke-Remote "systemctl enable docker >/dev/null 2>&1 || true"

Write-Host "== 3. Проверка =="
Invoke-Remote "sleep 2 && curl -s -o /dev/null -w 'HTTP %{http_code} /\n' -H 'Host: $DOMAIN' http://localhost/"
Invoke-Remote "curl -s -H 'Host: $DOMAIN' http://localhost/api/health"
Invoke-Remote "docker ps --filter name=$APP_NAME --format '{{.Names}}: {{.Status}}'"

Write-Host ""
Write-Host "Готово: https://${DOMAIN}"