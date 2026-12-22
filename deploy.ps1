# deploy.ps1 — деплой Todo-приложения на удалённый сервер
# Запуск из корня проекта:  powershell -ExecutionPolicy Bypass -File deploy.ps1
# Что делает:
#   1. загружает текущие исходники с ПК на сервер в /opt/todolist
#   2. собирает ОДИН docker-образ на сервере (Express: /api + статика фронтенда)
#   3. пересоздаёт контейнер (порт 3000, том todo-data для SQLite, автоперезапуск)

$ErrorActionPreference = "Stop"

$REMOTE_DIR = "/opt/todolist"
$APP_NAME   = "todolist"

$ProjectRoot = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }

# --- Параметры окружения из agent-config.md (формат KEY = value; файл в .gitignore) ---
$ConfigPath = Join-Path $ProjectRoot "agent-config.md"
if (-not (Test-Path $ConfigPath)) {
    throw "Нет файла agent-config.md — создай его (SSH_HOST, SSH_PORT, SSH_USER, SSH_KEY, DOMAIN, LETSENCRYPT_EMAIL)"
}
$EnvConfig = @{}
Get-Content $ConfigPath -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([A-Z_]+)\s*=\s*(.+?)\s*$') { $EnvConfig[$Matches[1]] = $Matches[2] }
}
foreach ($key in "SSH_HOST", "SSH_PORT", "SSH_USER", "SSH_KEY", "DOMAIN", "LETSENCRYPT_EMAIL") {
    if (-not $EnvConfig.ContainsKey($key)) { throw "В agent-config.md нет параметра $key" }
}
$SSH_HOST = $EnvConfig["SSH_HOST"]
$SSH_PORT = $EnvConfig["SSH_PORT"]
$SSH_USER = $EnvConfig["SSH_USER"]
$SSH_KEY  = $EnvConfig["SSH_KEY"] -replace '^~', $env:USERPROFILE
$DOMAIN   = $EnvConfig["DOMAIN"]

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
    "package.json", "Dockerfile", ".dockerignore"
) | ForEach-Object { Join-Path $ProjectRoot $_ }

foreach ($f in $files) {
    if (-not (Test-Path $f)) { throw "Нет файла: $f" }
}

# docker-compose.yml: подставить домен/email из agent-config.md и загрузить подготовленную копию
$staging = Join-Path $env:TEMP "todolist-deploy"
New-Item -ItemType Directory -Force -Path $staging | Out-Null
$compose = Get-Content (Join-Path $ProjectRoot "docker-compose.yml") -Raw -Encoding UTF8
$compose = $compose.Replace("__DOMAIN__", $DOMAIN).Replace("__LETSENCRYPT_EMAIL__", $EnvConfig["LETSENCRYPT_EMAIL"])
[System.IO.File]::WriteAllText((Join-Path $staging "docker-compose.yml"), $compose, (New-Object System.Text.UTF8Encoding $false))

Copy-ToServer $files
Copy-ToServer @( (Join-Path $staging "docker-compose.yml") )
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