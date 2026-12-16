# deploy.ps1 — деплой Todo-приложения на удалённый сервер
# Запуск из корня проекта:  powershell -ExecutionPolicy Bypass -File deploy.ps1
# Что делает:
#   1. загружает текущие исходники с ПК на сервер в /opt/todolist
#   2. собирает Docker-образ на сервере
#   3. пересоздаёт контейнер (порт 3000, автоперезапуск, старт вместе с сервером)

$ErrorActionPreference = "Stop"

$SSH_HOST   = "193.162.143.87"
$SSH_PORT   = "313"
$SSH_USER   = "root"
$SSH_KEY    = Join-Path $env:USERPROFILE ".ssh\id_ed25519"
$REMOTE_DIR = "/opt/todolist"
$APP_NAME   = "todolist"
$APP_PORT   = 3000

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

$files = @(
    "index.html", "package.json", "package-lock.json",
    "vite.config.js", "Dockerfile", "nginx.conf", ".dockerignore"
) | ForEach-Object { Join-Path $ProjectRoot $_ }

foreach ($f in $files) {
    if (-not (Test-Path $f)) { throw "Нет файла: $f" }
}
Copy-ToServer $files
Copy-ToServer @( (Join-Path $ProjectRoot "src") )
Write-Host "  Исходники загружены."

Write-Host "== 2. Сборка образа и запуск на сервере =="
Invoke-Remote "cd $REMOTE_DIR && docker build -t ${APP_NAME}:latest ."
Invoke-Remote "docker rm -f $APP_NAME 2>/dev/null || true"
Invoke-Remote "docker run -d --name $APP_NAME --restart unless-stopped -p ${APP_PORT}:${APP_PORT} ${APP_NAME}:latest"
Invoke-Remote "systemctl enable docker >/dev/null 2>&1 || true"

Write-Host "== 3. Проверка =="
Invoke-Remote "sleep 2 && curl -s -o /dev/null -w 'HTTP %{http_code}\n' http://localhost:${APP_PORT}/"
Invoke-Remote "docker ps --filter name=$APP_NAME --format '{{.Names}}: {{.Status}} ({{.Ports}})'"

Write-Host ""
Write-Host "Готово: http://${SSH_HOST}:${APP_PORT}"