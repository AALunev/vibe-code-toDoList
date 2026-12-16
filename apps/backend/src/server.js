import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const PORT = Number(process.env.PORT) || 3001
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'todos.db')
// В проде Express раздаёт собранный фронтенд из PUBLIC_DIR (см. Dockerfile)
const PUBLIC_DIR = process.env.PUBLIC_DIR ? path.resolve(process.env.PUBLIC_DIR) : ''

// ---------- База данных (SQLite: users, sessions, персональные todos) ----------
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true })
const db = new DatabaseSync(DB_PATH)
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT    NOT NULL,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token      TEXT    PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT    NOT NULL
  );
  CREATE TABLE IF NOT EXISTS todos (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    text       TEXT    NOT NULL,
    done       INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );
`)

// Миграция: колонка user_id + удаление старых задач без владельца (idempotent)
{
  const hasUserId = db.prepare('PRAGMA table_info(todos)').all().some((c) => c.name === 'user_id')
  if (!hasUserId) {
    db.exec('BEGIN')
    db.exec('ALTER TABLE todos ADD COLUMN user_id INTEGER REFERENCES users(id)')
    db.exec('DELETE FROM todos WHERE user_id IS NULL')
    db.exec('COMMIT')
  }
}

// ---------- Пароли (scrypt из node:crypto, без нативных зависимостей) ----------
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }

function hashPassword(password) {
  const salt = crypto.randomBytes(16)
  const hash = crypto.scryptSync(password, salt, 64, SCRYPT_OPTS)
  return `${salt.toString('hex')}:${hash.toString('hex')}`
}

function verifyPassword(password, stored) {
  const [saltHex, hashHex] = String(stored).split(':')
  if (!saltHex || !hashHex) return false
  const candidate = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), Buffer.from(hashHex, 'hex').length, SCRYPT_OPTS)
  return crypto.timingSafeEqual(Buffer.from(hashHex, 'hex'), candidate)
}

// ---------- Сессии (случайный токен в БД, TTL 30 дней) ----------
const SESSION_TTL_SECONDS = 30 * 24 * 3600

function createSession(userId) {
  db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run()
  const token = crypto.randomBytes(32).toString('hex')
  db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', ?))")
    .run(token, userId, `+${SESSION_TTL_SECONDS} seconds`)
  return token
}

function getUserByToken(token) {
  return db.prepare(`
    SELECT u.id, u.username
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > datetime('now')
  `).get(token) ?? null
}

function destroySession(token) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token)
}

function bearerToken(req) {
  const header = req.headers.authorization || ''
  return header.startsWith('Bearer ') ? header.slice(7).trim() : ''
}

function requireAuth(req, res, next) {
  const token = bearerToken(req)
  const user = token ? getUserByToken(token) : null
  if (!user) return res.status(401).json({ error: 'unauthorized' })
  req.user = user
  next()
}

const stmts = {
  findUser: db.prepare('SELECT id, username, password_hash FROM users WHERE username = ?'),
  insertUser: db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?) RETURNING id, username'),
  list: db.prepare('SELECT id, text, done, created_at FROM todos WHERE user_id = ? ORDER BY id DESC'),
  get: db.prepare('SELECT id, text, done, created_at FROM todos WHERE id = ? AND user_id = ?'),
  insert: db.prepare('INSERT INTO todos (text, user_id) VALUES (?, ?) RETURNING id, text, done, created_at'),
  update: db.prepare('UPDATE todos SET text = ?, done = ? WHERE id = ? AND user_id = ? RETURNING id, text, done, created_at'),
  remove: db.prepare('DELETE FROM todos WHERE id = ? AND user_id = ?'),
  clearDone: db.prepare('DELETE FROM todos WHERE done = 1 AND user_id = ?'),
}

const toRow = (t) => t && { id: t.id, text: t.text, done: !!t.done, created_at: t.created_at }

// ---------- API ----------
const app = express()
app.use(express.json())

app.get('/api/health', (_req, res) => res.json({ ok: true }))

// ---------- Аутентификация ----------
const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/

app.post('/api/auth/register', (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : ''
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  if (!USERNAME_RE.test(username)) {
    return res.status(400).json({ error: 'username: 3-32 символа, латиница/цифры/_.-' })
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'password: минимум 6 символов' })
  }
  try {
    const user = stmts.insertUser.get(username, hashPassword(password))
    const token = createSession(user.id)
    res.status(201).json({ token, user })
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'username уже занят' })
    }
    throw e
  }
})

app.post('/api/auth/login', (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : ''
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  const user = username ? stmts.findUser.get(username) : null
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'неверный логин или пароль' })
  }
  const token = createSession(user.id)
  res.json({ token, user: { id: user.id, username: user.username } })
})

app.post('/api/auth/logout', (req, res) => {
  const token = bearerToken(req)
  if (token) destroySession(token)
  res.status(204).end()
})

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ id: req.user.id, username: req.user.username })
})

// ---------- Задачи (только для авторизованных, только свои) ----------
app.use('/api/todos', requireAuth)

app.get('/api/todos', (req, res) => {
  res.json(stmts.list.all(req.user.id).map(toRow))
})

app.post('/api/todos', (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : ''
  if (!text) return res.status(400).json({ error: 'text is required' })
  res.status(201).json(toRow(stmts.insert.get(text, req.user.id)))
})

// ВАЖНО: регистрируем раньше /api/todos/:id, иначе "done" съест параметр id
app.delete('/api/todos/done', (req, res) => {
  res.json({ deleted: stmts.clearDone.run(req.user.id).changes })
})

app.patch('/api/todos/:id', (req, res) => {
  const id = Number(req.params.id)
  const existing = stmts.get.get(id, req.user.id)
  if (!existing) return res.status(404).json({ error: 'todo not found' })

  let { text, done } = req.body ?? {}
  if (text !== undefined) {
    if (typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'text must be a non-empty string' })
    }
    text = text.trim()
  } else {
    text = existing.text
  }
  if (done !== undefined && typeof done !== 'boolean') {
    return res.status(400).json({ error: 'done must be a boolean' })
  }
  const doneValue = done ?? !!existing.done

  const updated = stmts.update.get(text, doneValue ? 1 : 0, id, req.user.id)
  if (!updated) return res.status(404).json({ error: 'todo not found' })
  res.json(toRow(updated))
})

app.delete('/api/todos/:id', (req, res) => {
  const info = stmts.remove.run(Number(req.params.id), req.user.id)
  if (!info.changes) return res.status(404).json({ error: 'todo not found' })
  res.status(204).end()
})

// ---------- Продакшн: раздача фронтенда (всё не-/api → SPA) ----------
if (PUBLIC_DIR && fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR))
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.sendFile(path.join(PUBLIC_DIR, 'index.html'))
    }
    next()
  })
}

app.use((req, res) => res.status(404).json({ error: 'not found' }))

app.listen(PORT, () => {
  console.log(`todolist backend: http://localhost:${PORT}`)
  console.log(`sqlite: ${DB_PATH}${PUBLIC_DIR ? ` | frontend: ${PUBLIC_DIR}` : ''}`)
})