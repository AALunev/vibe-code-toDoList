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
  if (token) headers.Authorization = `Bearer ${token}`

  const res = await fetch(BASE + path, { ...options, headers })
  if (res.status === 401 && token && onUnauthorized) onUnauthorized()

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

  list: () => request('/todos'),
  create: (text) => request('/todos', { method: 'POST', body: JSON.stringify({ text }) }),
  update: (id, patch) => request(`/todos/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  remove: (id) => request(`/todos/${id}`, { method: 'DELETE' }),
  clearDone: () => request('/todos/done', { method: 'DELETE' }),

  adminUsers: () => request('/admin/users'),
  adminUpdateUser: (id, patch) => request(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
}