import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SCRYPT_OPTS, USERNAME_RE, hashPassword, verifyPassword } from './security.js'
import { generateShareToken, isValidShareMode } from './sharing.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// PORT=0 → случайный свободный порт (используется e2e-тестами); default 3001
const PORT = process.env.PORT !== undefined ? Number(process.env.PORT) : 3001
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
  CREATE TABLE IF NOT EXISTS lists (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    name         TEXT NOT NULL,
    user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    share_token  TEXT UNIQUE,          -- NULL = не расшарен
    share_mode   TEXT CHECK (share_mode IN ('view','edit')),
    created_at   TEXT NOT NULL DEFAULT (datetime('now'))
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

// Миграция: колонка todos.list_id (idempotent)
{
  const hasListId = db.prepare('PRAGMA table_info(todos)').all().some((c) => c.name === 'list_id')
  if (!hasListId) {
    db.exec('BEGIN')
    db.exec('ALTER TABLE todos ADD COLUMN list_id INTEGER REFERENCES lists(id)')
    db.exec('COMMIT')
  }
}

// Бэкфилл (идемпотентен, выполняется при каждом старте): каждому пользователю без списков
// создаётся список «Мои задачи», все задачи с list_id IS NULL привязываются к его списку.
{
  db.exec('BEGIN')
  db.exec(`
    INSERT INTO lists (name, user_id)
    SELECT 'Мои задачи', u.id FROM users u
    WHERE NOT EXISTS (SELECT 1 FROM lists l WHERE l.user_id = u.id)
  `)
  db.exec(`
    UPDATE todos SET list_id = (
      SELECT l.id FROM lists l WHERE l.user_id = todos.user_id ORDER BY l.id ASC LIMIT 1
    )
    WHERE list_id IS NULL AND user_id IS NOT NULL
  `)
  db.exec('COMMIT')
}

// Миграция: колонка is_admin у users (idempotent)
{
  const hasAdmin = db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'is_admin')
  if (!hasAdmin) {
    db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0')
  }
}

// Назначение первого админа на существующей БД (idempotent):
// если нет ни одного админа — админ 'Alexander' (NOCASE), иначе самый старый по id.
{
  const admins = db.prepare('SELECT COUNT(*) AS n FROM users WHERE is_admin = 1').get()
  if (admins.n === 0) {
    const target =
      db.prepare("SELECT id FROM users WHERE username = 'Alexander'").get() ??
      db.prepare('SELECT id FROM users ORDER BY id ASC LIMIT 1').get()
    if (target) db.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').run(target.id)
  }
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
    SELECT u.id, u.username, u.is_admin
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > datetime('now')
  `).get(token) ?? null
}

function destroySession(token) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token)
}

// Все сессии пользователя кроме текущей (после смены пароля — безопасный дефолт, FR5)
function destroyOtherSessions(userId, currentToken) {
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(userId, currentToken)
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

function requireAdmin(req, res, next) {
  if (!req.user?.is_admin) return res.status(403).json({ error: 'forbidden: admin only' })
  next()
}

const stmts = {
  findUser: db.prepare('SELECT id, username, password_hash, is_admin FROM users WHERE username = ?'),
  findUserById: db.prepare('SELECT id, username, password_hash FROM users WHERE id = ?'),
  userCount: db.prepare('SELECT COUNT(*) AS n FROM users'),
  insertUser: db.prepare('INSERT INTO users (username, password_hash, is_admin) VALUES (?, ?, ?) RETURNING id, username, is_admin'),
  adminListUsers: db.prepare('SELECT id, username, is_admin, created_at FROM users ORDER BY id ASC'),
  adminFindUser: db.prepare('SELECT id, username, is_admin FROM users WHERE id = ?'),
  adminUpdateUser: db.prepare('UPDATE users SET username = ?, password_hash = ?, is_admin = ? WHERE id = ? RETURNING id, username, is_admin'),
  adminCountAdmins: db.prepare('SELECT COUNT(*) AS n FROM users WHERE is_admin = 1'),
  list: db.prepare('SELECT id, text, done, created_at, list_id FROM todos WHERE user_id = ? ORDER BY id DESC'),
  listInList: db.prepare('SELECT id, text, done, created_at, list_id FROM todos WHERE user_id = ? AND list_id = ? ORDER BY id DESC'),
  get: db.prepare('SELECT id, text, done, created_at, list_id FROM todos WHERE id = ? AND user_id = ?'),
  insert: db.prepare('INSERT INTO todos (text, user_id, list_id) VALUES (?, ?, ?) RETURNING id, text, done, created_at, list_id'),
  update: db.prepare('UPDATE todos SET text = ?, done = ? WHERE id = ? AND user_id = ? RETURNING id, text, done, created_at, list_id'),
  remove: db.prepare('DELETE FROM todos WHERE id = ? AND user_id = ?'),
  clearDone: db.prepare('DELETE FROM todos WHERE done = 1 AND user_id = ?'),

  // Списки
  listAll: db.prepare('SELECT id, name, created_at, share_token, share_mode FROM lists WHERE user_id = ? ORDER BY id ASC'),
  findList: db.prepare('SELECT id, name, created_at, share_token, share_mode FROM lists WHERE id = ? AND user_id = ?'),
  insertList: db.prepare('INSERT INTO lists (name, user_id) VALUES (?, ?) RETURNING id, name, created_at, share_token, share_mode'),
  insertDefaultList: db.prepare("INSERT INTO lists (name, user_id) VALUES ('Мои задачи', ?)"),
  oldestList: db.prepare('SELECT id FROM lists WHERE user_id = ? ORDER BY id ASC LIMIT 1'),
  countLists: db.prepare('SELECT COUNT(*) AS n FROM lists WHERE user_id = ?'),
  updateListName: db.prepare('UPDATE lists SET name = ? WHERE id = ? AND user_id = ? RETURNING id, name, created_at, share_token, share_mode'),
  deleteList: db.prepare('DELETE FROM lists WHERE id = ? AND user_id = ?'),
  deleteTodosOfList: db.prepare('DELETE FROM todos WHERE list_id = ?'),

  // Шаринг (владелец)
  setShare: db.prepare('UPDATE lists SET share_token = ?, share_mode = ? WHERE id = ? AND user_id = ? RETURNING share_token, share_mode'),
  clearShare: db.prepare('UPDATE lists SET share_token = NULL, share_mode = NULL WHERE id = ? AND user_id = ?'),

  // Шаринг (публичный доступ по токену)
  findShareByToken: db.prepare(`
    SELECT l.id AS list_id, l.user_id, l.name AS list_name, l.share_mode AS mode, u.username AS owner_username
    FROM lists l JOIN users u ON u.id = l.user_id
    WHERE l.share_token = ?
  `),
  shareTodos: db.prepare('SELECT id, text, done, created_at FROM todos WHERE list_id = ? ORDER BY id DESC'),
  shareGetTodo: db.prepare('SELECT id, text, done FROM todos WHERE id = ? AND list_id = ?'),
  shareInsertTodo: db.prepare('INSERT INTO todos (text, user_id, list_id) VALUES (?, ?, ?) RETURNING id, text, done, created_at'),
  shareUpdateTodo: db.prepare('UPDATE todos SET text = ?, done = ? WHERE id = ? AND list_id = ? RETURNING id, text, done, created_at'),
  shareRemoveTodo: db.prepare('DELETE FROM todos WHERE id = ? AND list_id = ?'),
}

const toRow = (t) => t && { id: t.id, text: t.text, done: !!t.done, created_at: t.created_at, list_id: t.list_id ?? null }
const toPublicTodo = (t) => t && { id: t.id, text: t.text, done: !!t.done, created_at: t.created_at }

// Имя списка: 1–64 символа после trim, иначе null (допущение ТЗ §10: дубли имён допустимы)
function validListName(raw) {
  if (typeof raw !== 'string') return null
  const name = raw.trim()
  return name.length >= 1 && name.length <= 64 ? name : null
}

// ---------- API ----------
const app = express()
app.use(express.json())

app.get('/api/health', (_req, res) => res.json({ ok: true }))

// ---------- Аутентификация ----------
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
    // Первый зарегистрированный пользователь становится админом (см. §8 ТЗ: гонка — допущение)
    const isAdmin = stmts.userCount.get().n === 0 ? 1 : 0
    const user = stmts.insertUser.get(username, hashPassword(password), isAdmin)
    stmts.insertDefaultList.run(user.id) // FR2: у нового пользователя сразу список «Мои задачи»
    const token = createSession(user.id)
    res.status(201).json({ token, user: { ...user, is_admin: !!user.is_admin } })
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
  res.json({ token, user: { id: user.id, username: user.username, is_admin: !!user.is_admin } })
})

app.post('/api/auth/logout', (req, res) => {
  const token = bearerToken(req)
  if (token) destroySession(token)
  res.status(204).end()
})

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ id: req.user.id, username: req.user.username, is_admin: !!req.user.is_admin })
})

// Смена пароля: старый пароль + новый (FR4/FR5); повтор нового — только UI-валидация
app.post('/api/auth/change-password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body ?? {}
  if (typeof newPassword !== 'string' || newPassword.length < 6) {
    return res.status(400).json({ error: 'newPassword: минимум 6 символов' })
  }
  const user = stmts.findUserById.get(req.user.id)
  if (!user || !verifyPassword(typeof currentPassword === 'string' ? currentPassword : '', user.password_hash)) {
    return res.status(401).json({ error: 'неверный текущий пароль' })
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.user.id)
  destroyOtherSessions(req.user.id, bearerToken(req)) // текущая сессия остаётся валидной
  res.json({ ok: true })
})

// ---------- Админ-панель: управление пользователями ----------
app.use('/api/admin', requireAuth, requireAdmin)

app.get('/api/admin/users', (_req, res) => {
  res.json(stmts.adminListUsers.all().map((u) => ({ ...u, is_admin: !!u.is_admin })))
})

app.patch('/api/admin/users/:id', (req, res) => {
  const id = Number(req.params.id)
  const existing = stmts.adminFindUser.get(id)
  if (!existing) return res.status(404).json({ error: 'user not found' })

  let { username, password, is_admin } = req.body ?? {}

  if (username !== undefined) {
    if (typeof username !== 'string' || !USERNAME_RE.test(username.trim())) {
      return res.status(400).json({ error: 'username: 3-32 символа, латиница/цифры/_.-' })
    }
    username = username.trim()
  } else {
    username = existing.username
  }

  let passwordHash = null
  if (password !== undefined) {
    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ error: 'password: минимум 6 символов' })
    }
    passwordHash = hashPassword(password)
  }

  if (is_admin !== undefined && typeof is_admin !== 'boolean') {
    return res.status(400).json({ error: 'is_admin must be a boolean' })
  }
  const isAdminValue = is_admin ?? !!existing.is_admin

  // Защита от «последнего админа»: нельзя снять статус у единственного админа
  if (existing.is_admin && !isAdminValue) {
    const admins = stmts.adminCountAdmins.get()
    if (admins.n <= 1) {
      return res.status(400).json({ error: 'нельзя снять админа с единственного администратора' })
    }
  }

  try {
    const updated = passwordHash !== null
      ? stmts.adminUpdateUser.get(username, passwordHash, isAdminValue ? 1 : 0, id)
      : db.prepare('UPDATE users SET username = ?, is_admin = ? WHERE id = ? RETURNING id, username, is_admin')
          .get(username, isAdminValue ? 1 : 0, id)
    res.json({ ...updated, is_admin: !!updated.is_admin })
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'username уже занят' })
    }
    throw e
  }
})

// ---------- Списки (только для авторизованных, только свои) ----------
app.use('/api/lists', requireAuth)

app.get('/api/lists', (req, res) => {
  res.json(stmts.listAll.all(req.user.id))
})

app.post('/api/lists', (req, res) => {
  const name = validListName(req.body?.name)
  if (!name) return res.status(400).json({ error: 'name: 1-64 символа' })
  res.status(201).json(stmts.insertList.get(name, req.user.id))
})

app.patch('/api/lists/:id', (req, res) => {
  const name = validListName(req.body?.name)
  if (!name) return res.status(400).json({ error: 'name: 1-64 символа' })
  const updated = stmts.updateListName.get(name, Number(req.params.id), req.user.id)
  if (!updated) return res.status(404).json({ error: 'list not found' })
  res.json(updated)
})

app.delete('/api/lists/:id', (req, res) => {
  const id = Number(req.params.id)
  const list = stmts.findList.get(id, req.user.id)
  if (!list) return res.status(404).json({ error: 'list not found' })
  if (stmts.countLists.get(req.user.id).n <= 1) {
    return res.status(400).json({ error: 'нельзя удалить единственный список' })
  }
  // Удаление вместе с задачами и шарингом (шаринг умрёт вместе со строкой списка)
  db.exec('BEGIN')
  try {
    stmts.deleteTodosOfList.run(id)
    stmts.deleteList.run(id, req.user.id)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  res.status(204).end()
})

// ---------- Шаринг (владелец, requireAuth) ----------

app.post('/api/lists/:id/share', (req, res) => {
  const mode = req.body?.mode
  if (!isValidShareMode(mode)) return res.status(400).json({ error: "mode: 'view' или 'edit'" })
  const list = stmts.findList.get(Number(req.params.id), req.user.id)
  if (!list) return res.status(404).json({ error: 'list not found' })
  if (list.share_token) {
    return res.status(409).json({ error: 'список уже расшарен: сначала отзовите доступ или обновите ссылку' })
  }
  const token = generateShareToken()
  stmts.setShare.get(token, mode, list.id, req.user.id)
  res.json({ share_token: token, share_mode: mode, url: `/s/${token}` })
})

app.patch('/api/lists/:id/share', (req, res) => {
  const mode = req.body?.mode
  if (!isValidShareMode(mode)) return res.status(400).json({ error: "mode: 'view' или 'edit'" })
  const list = stmts.findList.get(Number(req.params.id), req.user.id)
  if (!list) return res.status(404).json({ error: 'list not found' })
  if (!list.share_token) return res.status(404).json({ error: 'шаринг не создан' })
  const updated = stmts.setShare.get(list.share_token, mode, list.id, req.user.id)
  res.json(updated)
})

app.delete('/api/lists/:id/share', (req, res) => {
  const list = stmts.findList.get(Number(req.params.id), req.user.id)
  if (!list) return res.status(404).json({ error: 'list not found' })
  if (!list.share_token) return res.status(404).json({ error: 'шаринг не создан' })
  stmts.clearShare.run(list.id, req.user.id)
  res.status(204).end()
})

// Перегенерация токена: старый перестаёт работать, режим сохраняется
app.post('/api/lists/:id/share/refresh', (req, res) => {
  const list = stmts.findList.get(Number(req.params.id), req.user.id)
  if (!list) return res.status(404).json({ error: 'list not found' })
  if (!list.share_token) return res.status(404).json({ error: 'шаринг не создан' })
  const token = generateShareToken()
  const updated = stmts.setShare.get(token, list.share_mode, list.id, req.user.id)
  res.json(updated)
})

// ---------- Публичный доступ по токену шаринга (БЕЗ авторизации) ----------
// ВАЖНО: эти роуты регистрируются до любых app.use с requireAuth, пересекающих префиксы.

function findShare(token) {
  return typeof token === 'string' && token ? stmts.findShareByToken.get(token) ?? null : null
}

app.get('/api/share/:token', (req, res) => {
  const share = findShare(req.params.token)
  if (!share) return res.status(404).json({ error: 'ссылка недействительна' })
  res.json({
    list_name: share.list_name,
    owner_username: share.owner_username,
    mode: share.mode,
    todos: stmts.shareTodos.all(share.list_id).map(toPublicTodo),
  })
})

app.post('/api/share/:token/todos', (req, res) => {
  const share = findShare(req.params.token)
  if (!share) return res.status(404).json({ error: 'ссылка недействительна' })
  if (share.mode !== 'edit') return res.status(403).json({ error: 'доступ только для просмотра' })
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : ''
  if (!text) return res.status(400).json({ error: 'text is required' })
  res.status(201).json(toPublicTodo(stmts.shareInsertTodo.get(text, share.user_id, share.list_id)))
})

app.patch('/api/share/:token/todos/:id', (req, res) => {
  const share = findShare(req.params.token)
  if (!share) return res.status(404).json({ error: 'ссылка недействительна' })
  if (share.mode !== 'edit') return res.status(403).json({ error: 'доступ только для просмотра' })
  const id = Number(req.params.id)
  const existing = stmts.shareGetTodo.get(id, share.list_id)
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

  const updated = stmts.shareUpdateTodo.get(text, doneValue ? 1 : 0, id, share.list_id)
  if (!updated) return res.status(404).json({ error: 'todo not found' })
  res.json(toPublicTodo(updated))
})

app.delete('/api/share/:token/todos/:id', (req, res) => {
  const share = findShare(req.params.token)
  if (!share) return res.status(404).json({ error: 'ссылка недействительна' })
  if (share.mode !== 'edit') return res.status(403).json({ error: 'доступ только для просмотра' })
  const info = stmts.shareRemoveTodo.run(Number(req.params.id), share.list_id)
  if (!info.changes) return res.status(404).json({ error: 'todo not found' })
  res.status(204).end()
})

// ---------- Задачи (только для авторизованных, только свои) ----------
app.use('/api/todos', requireAuth)

app.get('/api/todos', (req, res) => {
  // Опциональный фильтр list_id (обратно-совместимо: без него — все свои задачи)
  if (req.query.list_id !== undefined) {
    const id = Number(req.query.list_id)
    const list = Number.isInteger(id) ? stmts.findList.get(id, req.user.id) : null
    if (!list) return res.status(404).json({ error: 'list not found' })
    return res.json(stmts.listInList.all(req.user.id, id).map(toRow))
  }
  res.json(stmts.list.all(req.user.id).map(toRow))
})

app.post('/api/todos', (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : ''
  if (!text) return res.status(400).json({ error: 'text is required' })

  let listId
  if (req.body?.list_id !== undefined) {
    const id = Number(req.body.list_id)
    const list = Number.isInteger(id) ? stmts.findList.get(id, req.user.id) : null
    if (!list) return res.status(404).json({ error: 'list not found' })
    listId = id
  } else {
    // Без list_id — самый старый список пользователя (дефолтный «Мои задачи»)
    let oldest = stmts.oldestList.get(req.user.id)
    if (!oldest) {
      stmts.insertDefaultList.run(req.user.id) // defensively: список всегда есть, но подстрахуемся
      oldest = stmts.oldestList.get(req.user.id)
    }
    listId = oldest.id
  }
  res.status(201).json(toRow(stmts.insert.get(text, req.user.id, listId)))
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

const server = app.listen(PORT, () => {
  // Фактический порт (важно при PORT=0 — e2e-тесты читают его из этого лога)
  console.log(`todolist backend: http://localhost:${server.address().port}`)
  console.log(`sqlite: ${DB_PATH}${PUBLIC_DIR ? ` | frontend: ${PUBLIC_DIR}` : ''}`)
})