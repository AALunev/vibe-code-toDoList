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
    // listId опционален: без него — все свои задачи (обратно-совместимо со старыми тестами)
    listTodos: (token, listId) => request('GET', listId ? `/api/todos?list_id=${listId}` : '/api/todos', { token }),
    createTodo: (text, token, listId) =>
      request('POST', '/api/todos', { body: listId ? { text, list_id: listId } : { text }, token }),
    updateTodo: (id, patch, token) => request('PATCH', `/api/todos/${id}`, { body: patch, token }),
    deleteTodo: (id, token) => request('DELETE', `/api/todos/${id}`, { token }),
    clearDone: (token) => request('DELETE', '/api/todos/done', { token }),

    adminListUsers: (token) => request('GET', '/api/admin/users', { token }),
    adminUpdateUser: (id, patch, token) => request('PATCH', `/api/admin/users/${id}`, { body: patch, token }),

    // Списки (requireAuth)
    listLists: (token) => request('GET', '/api/lists', { token }),
    createList: (name, token) => request('POST', '/api/lists', { body: { name }, token }),
    renameList: (id, name, token) => request('PATCH', `/api/lists/${id}`, { body: { name }, token }),
    removeList: (id, token) => request('DELETE', `/api/lists/${id}`, { token }),

    // Шаринг — управление владельцем (requireAuth)
    createShare: (id, mode, token) => request('POST', `/api/lists/${id}/share`, { body: { mode }, token }),
    setShareMode: (id, mode, token) => request('PATCH', `/api/lists/${id}/share`, { body: { mode }, token }),
    revokeShare: (id, token) => request('DELETE', `/api/lists/${id}/share`, { token }),
    refreshShare: (id, token) => request('POST', `/api/lists/${id}/share/refresh`, { token }),

    // Публичный доступ по токену — БЕЗ Bearer-токена
    publicShare: (shareToken) => request('GET', `/api/share/${shareToken}`),
    publicAddTodo: (shareToken, text) => request('POST', `/api/share/${shareToken}/todos`, { body: { text } }),
    publicUpdateTodo: (shareToken, id, patch) => request('PATCH', `/api/share/${shareToken}/todos/${id}`, { body: patch }),
    publicRemoveTodo: (shareToken, id) => request('DELETE', `/api/share/${shareToken}/todos/${id}`),
  }
}