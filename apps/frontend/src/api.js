// Клиент REST API. В проде всё на одном Origins, в dev — vite-прокси /api → :3001
const BASE = '/api'

async function request(path, options = {}) {
  const res = await fetch(BASE + path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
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
  list: () => request('/todos'),
  create: (text) => request('/todos', { method: 'POST', body: JSON.stringify({ text }) }),
  update: (id, patch) => request(`/todos/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  remove: (id) => request(`/todos/${id}`, { method: 'DELETE' }),
  clearDone: () => request('/todos/done', { method: 'DELETE' }),
}