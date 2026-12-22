// HTTP-клиент для e2e-тестов: обёртка над fetch с JSON и Bearer-токеном.
export function createApi(port) {
  const base = `http://127.0.0.1:${port}`

  async function request(method, url, { body, token } = {}) {
    const headers = {}
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (token) headers['Authorization'] = `Bearer ${token}`
    const res = await fetch(base + url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    const text = await res.text()
    let data = null
    if (text) {
      try { data = JSON.parse(text) } catch { data = text }
    }
    return { status: res.status, data }
  }

  return {
    base,
    health: () => request('GET', '/api/health'),
    register: (username, password) => request('POST', '/api/auth/register', { body: { username, password } }),
    login: (username, password) => request('POST', '/api/auth/login', { body: { username, password } }),
    logout: (token) => request('POST', '/api/auth/logout', { token }),
    me: (token) => request('GET', '/api/auth/me', { token }),
    changePassword: (currentPassword, newPassword, token) =>
      request('POST', '/api/auth/change-password', { body: { currentPassword, newPassword }, token }),
    listTodos: (token) => request('GET', '/api/todos', { token }),
    createTodo: (text, token) => request('POST', '/api/todos', { body: { text }, token }),
    updateTodo: (id, patch, token) => request('PATCH', `/api/todos/${id}`, { body: patch, token }),
    deleteTodo: (id, token) => request('DELETE', `/api/todos/${id}`, { token }),
    clearDone: (token) => request('DELETE', '/api/todos/done', { token }),

    adminListUsers: (token) => request('GET', '/api/admin/users', { token }),
    adminUpdateUser: (id, patch, token) => request('PATCH', `/api/admin/users/${id}`, { body: patch, token }),
  }
}