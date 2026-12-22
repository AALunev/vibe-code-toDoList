// Клиент REST API. В проде всё на одном Origins, в dev — vite-прокси /api → :3001
const BASE = '/api'
const TOKEN_KEY = 'vue-todo:token'

let token = (() => {
  try { return localStorage.getItem(TOKEN_KEY) || '' } catch { return '' }
})()
let onUnauthorized = null

export function getToken() {
  return token
}

export function setToken(value) {
  token = value || ''
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch { /* localStorage недоступен */ }
}

// Колбэк вызывается при 401, когда запрос уходил с токеном (истёкшая сессия)
export function setOnUnauthorized(fn) {
  onUnauthorized = fn
}

async function request(path, options = {}) {
  const headers = { 'Content-Type': 'application/json' }
  // public: публичные share-запросы идут без Bearer и не триггерят onUnauthorized при 401 (§8 ТЗ)
  if (token && !options.public) headers.Authorization = `Bearer ${token}`

  const res = await fetch(BASE + path, { ...options, headers })
  // skipAuthRedirect: не разлогинивать при 401 от change-password (неверный старый пароль — это ошибка формы, а не истёкшая сессия)
  if (res.status === 401 && token && onUnauthorized && !options.skipAuthRedirect && !options.public) onUnauthorized()

  if (!res.ok) {
    let message = `HTTP ${res.status}`
    try {
      const data = await res.json()
      if (data?.error) message = data.error
    } catch { /* тело не JSON */ }
    throw new Error(message)
  }
  return res.status === 204 ? null : res.json()
}

export const api = {
  register: (username, password) => request('/auth/register', { method: 'POST', body: JSON.stringify({ username, password }) }),
  login: (username, password) => request('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  me: () => request('/auth/me'),
  changePassword: (currentPassword, newPassword) =>
    request('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
      skipAuthRedirect: true,
    }),

  // listId опционален: без него — все свои задачи (обратно-совместимо)
  list: (listId) => request(listId ? `/todos?list_id=${listId}` : '/todos'),
  create: (text, listId) =>
    request('/todos', { method: 'POST', body: JSON.stringify(listId ? { text, list_id: listId } : { text }) }),
  update: (id, patch) => request(`/todos/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  remove: (id) => request(`/todos/${id}`, { method: 'DELETE' }),
  clearDone: () => request('/todos/done', { method: 'DELETE' }),

  lists: () => request('/lists'),
  createList: (name) => request('/lists', { method: 'POST', body: JSON.stringify({ name }) }),
  renameList: (id, name) => request(`/lists/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
  removeList: (id) => request(`/lists/${id}`, { method: 'DELETE' }),

  createShare: (id, mode) => request(`/lists/${id}/share`, { method: 'POST', body: JSON.stringify({ mode }) }),
  setShareMode: (id, mode) => request(`/lists/${id}/share`, { method: 'PATCH', body: JSON.stringify({ mode }) }),
  revokeShare: (id) => request(`/lists/${id}/share`, { method: 'DELETE' }),
  refreshShare: (id) => request(`/lists/${id}/share/refresh`, { method: 'POST' }),

  // Публичный доступ по токену — без Bearer-заголовка (ShareView)
  shareInfo: (shareToken) => request(`/share/${shareToken}`, { public: true }),
  shareAddTodo: (shareToken, text) =>
    request(`/share/${shareToken}/todos`, { method: 'POST', body: JSON.stringify({ text }), public: true }),
  shareUpdateTodo: (shareToken, id, patch) =>
    request(`/share/${shareToken}/todos/${id}`, { method: 'PATCH', body: JSON.stringify(patch), public: true }),
  shareRemoveTodo: (shareToken, id) =>
    request(`/share/${shareToken}/todos/${id}`, { method: 'DELETE', public: true }),

  adminUsers: () => request('/admin/users'),
  adminUpdateUser: (id, patch) => request(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
}