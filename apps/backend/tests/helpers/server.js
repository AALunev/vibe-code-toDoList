// Хелпер для e2e-тестов: поднимает РЕАЛЬНЫЙ серверный процесс
// (node src/server.js) на случайном свободном порту (PORT=0) с временной БД.
// Тесты общаются с ним только по HTTP (fetch) — это честный end-to-end:
// процесс, SQLite, маршрутизация и логика работают как в проде.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const BACKEND_ROOT = path.resolve(__dirname, '..', '..')

/**
 * Запускает сервер и ждёт строку лога с портом.
 * @returns {Promise<{ port: number, dbPath: string, child: import('node:child_process').ChildProcess }>}
 */
export function startServer() {
  const tmpDir = path.join(BACKEND_ROOT, 'tests', 'tmp')
  fs.mkdirSync(tmpDir, { recursive: true })
  const dbPath = path.join(tmpDir, `e2e-${crypto.randomBytes(6).toString('hex')}.db`)

  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['src/server.js'], {
      cwd: BACKEND_ROOT,
      env: { ...process.env, PORT: '0', DB_PATH: dbPath },
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    let settled = false
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        child.kill()
        reject(new Error('e2e server: таймаут запуска (10s)'))
      }
    }, 10_000)

    let stdout = ''
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString()
      const m = stdout.match(/http:\/\/localhost:(\d+)/)
      if (m && !settled) {
        settled = true
        clearTimeout(timer)
        resolve({ port: Number(m[1]), dbPath, child })
      }
    })
    child.stderr.on('data', (d) => process.stderr.write(`[e2e server stderr] ${d}`))
    child.on('exit', (code) => {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        reject(new Error(`e2e server: процесс завершился до готовности (код ${code})`))
      }
    })
  })
}

/** Останавливает сервер и удаляет временные файлы БД. */
export async function stopServer(s) {
  if (!s) return
  if (s.child.exitCode === null && !s.child.killed) {
    await new Promise((resolve) => {
      s.child.once('exit', resolve)
      s.child.kill()
    })
  }
  for (const f of [s.dbPath, `${s.dbPath}-wal`, `${s.dbPath}-shm`]) {
    fs.rmSync(f, { force: true })
  }
}