import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const PORT = Number(process.env.PORT) || 3001
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'todos.db')
// В проде Express раздаёт собранный фронтенд из PUBLIC_DIR (см. Dockerfile)
const PUBLIC_DIR = process.env.PUBLIC_DIR ? path.resolve(process.env.PUBLIC_DIR) : ''

// ---------- База данных (SQLite, общая для всех, без аутентификации) ----------
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true })
const db = new DatabaseSync(DB_PATH)
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS todos (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    text       TEXT    NOT NULL,
    done       INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );
`)

const stmts = {
  list: db.prepare('SELECT id, text, done, created_at FROM todos ORDER BY id DESC'),
  get: db.prepare('SELECT id, text, done, created_at FROM todos WHERE id = ?'),
  insert: db.prepare('INSERT INTO todos (text) VALUES (?) RETURNING id, text, done, created_at'),
  update: db.prepare('UPDATE todos SET text = ?, done = ? WHERE id = ? RETURNING id, text, done, created_at'),
  remove: db.prepare('DELETE FROM todos WHERE id = ?'),
  clearDone: db.prepare('DELETE FROM todos WHERE done = 1'),
}

const toRow = (t) => t && { id: t.id, text: t.text, done: !!t.done, created_at: t.created_at }

// ---------- API ----------
const app = express()
app.use(express.json())

app.get('/api/health', (_req, res) => res.json({ ok: true }))

app.get('/api/todos', (_req, res) => {
  res.json(stmts.list.all().map(toRow))
})

app.post('/api/todos', (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : ''
  if (!text) return res.status(400).json({ error: 'text is required' })
  res.status(201).json(toRow(stmts.insert.get(text)))
})

// ВАЖНО: регистрируем раньше /api/todos/:id, иначе "done" съест параметр id
app.delete('/api/todos/done', (_req, res) => {
  res.json({ deleted: stmts.clearDone.run().changes })
})

app.patch('/api/todos/:id', (req, res) => {
  const id = Number(req.params.id)
  const existing = stmts.get.get(id)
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

  res.json(toRow(stmts.update.get(text, doneValue ? 1 : 0, id)))
})

app.delete('/api/todos/:id', (req, res) => {
  const info = stmts.remove.run(Number(req.params.id))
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