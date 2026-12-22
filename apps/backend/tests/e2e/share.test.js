// E2E-тесты шаринга: создание/режимы/отзыв/refresh, публичный доступ без авторизации.
import { startServer, stopServer } from '../helpers/server.js'
import { createApi } from '../helpers/api.js'

let server
let api

beforeAll(async () => {
  server = await startServer()
  api = createApi(server.port)
})

afterAll(async () => {
  await stopServer(server)
})

async function registerUser(username) {
  const { data } = await api.register(username, 'password1')
  return data.token
}

// Юзер со списком «Второй» (не дефолтным) — удобно шарить отдельно от «Мои задачи»
async function setupSharedUser(username) {
  const token = await registerUser(username)
  const { data: lists } = await api.listLists(token)
  const { data: second } = await api.createList('Второй', token)
  return { token, defaultList: lists[0], second }
}

describe('шаринг: создание (владелец)', () => {
  test('создание шаринга mode=edit → 200 {share_token, share_mode, url}; токен виден в GET /api/lists (сценарий 12)', async () => {
    const { token, second } = await setupSharedUser('sharecreate')
    const { status, data } = await api.createShare(second.id, 'edit', token)
    expect(status).toBe(200)
    expect(typeof data.share_token).toBe('string')
    expect(data.share_token).toMatch(/^[0-9a-f]{32}$/)
    expect(data.share_mode).toBe('edit')
    expect(data.url).toBe(`/s/${data.share_token}`)

    const { data: lists } = await api.listLists(token)
    const shared = lists.find(l => l.id === second.id)
    expect(shared.share_token).toBe(data.share_token)
    expect(shared.share_mode).toBe('edit')
  })

  test('повторное создание шаринга → 409 (сценарий 13)', async () => {
    const { token, second } = await setupSharedUser('sharedup')
    await api.createShare(second.id, 'view', token)
    expect((await api.createShare(second.id, 'edit', token)).status).toBe(409)
  })

  test('mode — не view/edit → 400 (сценарий 14)', async () => {
    const { token, second } = await setupSharedUser('badmode')
    expect((await api.createShare(second.id, 'foo', token)).status).toBe(400)
    expect((await api.createShare(second.id, undefined, token)).status).toBe(400)
    expect((await api.createShare(second.id, 'VIEW', token)).status).toBe(400)
    // чужой список → 404
    expect((await api.createShare(second.id, 'edit', await registerUser('nobody'))).status).toBe(404)
  })
})

describe('шаринг: смена режима, отзыв, refresh', () => {
  test('смена режима view→edit → 200, mode=edit (сценарий 15)', async () => {
    const { token, second } = await setupSharedUser('switchmode')
    await api.createShare(second.id, 'view', token)
    const { status, data } = await api.setShareMode(second.id, 'edit', token)
    expect(status).toBe(200)
    expect(data.share_mode).toBe('edit')
    expect((await api.setShareMode(second.id, 'foo', token)).status).toBe(400)
  })

  test('смена режима у несуществующего/нерасшаренного шаринга → 404', async () => {
    const { token, second } = await setupSharedUser('nosuchshare')
    expect((await api.setShareMode(second.id, 'edit', token)).status).toBe(404)
    expect((await api.setShareMode(99999, 'edit', token)).status).toBe(404)
  })

  test('отзыв шаринга → 204; публичный GET → 404 (сценарий 16)', async () => {
    const { token, second } = await setupSharedUser('revoke')
    const { data: share } = await api.createShare(second.id, 'edit', token)
    expect((await api.revokeShare(second.id, token)).status).toBe(204)
    expect((await api.publicShare(share.share_token)).status).toBe(404)
    // повторный отзыв → 404
    expect((await api.revokeShare(second.id, token)).status).toBe(404)
  })

  test('refresh: новый токен работает, старый → 404, режим сохраняется (сценарий 17)', async () => {
    const { token, second } = await setupSharedUser('refresh')
    const { data: old } = await api.createShare(second.id, 'edit', token)
    const { status, data: fresh } = await api.refreshShare(second.id, token)
    expect(status).toBe(200)
    expect(fresh.share_token).not.toBe(old.share_token)
    expect(fresh.share_mode).toBe('edit')
    expect((await api.publicShare(fresh.share_token)).status).toBe(200)
    expect((await api.publicShare(old.share_token)).status).toBe(404)
  })

  test('refresh без шаринга → 404', async () => {
    const { token, second } = await setupSharedUser('refreshnone')
    expect((await api.refreshShare(second.id, token)).status).toBe(404)
  })
})

describe('шаринг: публичный доступ без авторизации', () => {
  test('GET по токену без Bearer → 200 {list_name, owner_username, mode, todos}; нет user_id/токена (сценарий 18)', async () => {
    const { token, second } = await setupSharedUser('publicget')
    await api.createTodo('публичная задача', token, second.id)
    const { data: share } = await api.createShare(second.id, 'view', token)

    const { status, data } = await api.publicShare(share.share_token) // без токена авторизации
    expect(status).toBe(200)
    expect(data.list_name).toBe('Второй')
    expect(data.owner_username).toBe('publicget')
    expect(data.mode).toBe('view')
    expect(Array.isArray(data.todos)).toBe(true)
    expect(data.todos.some(t => t.text === 'публичная задача')).toBe(true)
    expect(data.todos[0]).toHaveProperty('id')
    expect(data.todos[0]).toHaveProperty('text')
    expect(data.todos[0]).toHaveProperty('done')
    expect(data.todos[0]).toHaveProperty('created_at')
    // NFR2: ничего лишнего
    expect(data.user_id).toBeUndefined()
    expect(data.share_token).toBeUndefined()
    expect(data.todos[0].user_id).toBeUndefined()
    expect(data.todos[0].list_id).toBeUndefined()
    expect(JSON.stringify(data)).not.toContain(share.share_token)
  })

  test('GET по мусорному/отозванному токену → 404 (сценарий 19)', async () => {
    expect((await api.publicShare('musorniy-token')).status).toBe(404)
    expect((await api.publicShare('')).status).toBe(404)
  })
})

describe('шаринг: публичные мутации', () => {
  test('POST/PATCH/DELETE в режиме edit → 201/200/204; владелец видит изменения (сценарий 20)', async () => {
    const { token, second } = await setupSharedUser('editmode')
    const { data: share } = await api.createShare(second.id, 'edit', token)

    // Добавление публичным POST
    const added = await api.publicAddTodo(share.share_token, 'из приватного окна')
    expect(added.status).toBe(201)
    expect(added.data.text).toBe('из приватного окна')
    expect(added.data.done).toBe(false)

    // Видно владельцу
    const ownerView = await api.listTodos(token, second.id)
    expect(ownerView.data.some(t => t.id === added.data.id)).toBe(true)

    // Публичный PATCH done
    const patched = await api.publicUpdateTodo(share.share_token, added.data.id, { done: true })
    expect(patched.status).toBe(200)
    expect(patched.data.done).toBe(true)
    const afterDone = await api.listTodos(token, second.id)
    expect(afterDone.data.find(t => t.id === added.data.id).done).toBe(true)

    // Публичный PATCH text
    const renamed = await api.publicUpdateTodo(share.share_token, added.data.id, { text: 'переименовано' })
    expect(renamed.status).toBe(200)
    expect(renamed.data.text).toBe('переименовано')

    // Негативы публичной мутации
    expect((await api.publicAddTodo(share.share_token, '')).status).toBe(400)
    expect((await api.publicUpdateTodo(share.share_token, added.data.id, { done: 'yes' })).status).toBe(400)

    // Публичный DELETE
    expect((await api.publicRemoveTodo(share.share_token, added.data.id)).status).toBe(204)
    const afterRemove = await api.listTodos(token, second.id)
    expect(afterRemove.data.some(t => t.id === added.data.id)).toBe(false)
    expect((await api.publicRemoveTodo(share.share_token, added.data.id)).status).toBe(404)
  })

  test('публичная мутация в режиме view → 403 (сценарий 21)', async () => {
    const { token, second } = await setupSharedUser('viewmode')
    const { data: task } = await api.createTodo('только чтение', token, second.id)
    const { data: share } = await api.createShare(second.id, 'view', token)

    expect((await api.publicAddTodo(share.share_token, 'нельзя')).status).toBe(403)
    expect((await api.publicUpdateTodo(share.share_token, task.id, { done: true })).status).toBe(403)
    expect((await api.publicRemoveTodo(share.share_token, task.id)).status).toBe(403)
    // Задача не изменилась
    const ownerView = await api.listTodos(token, second.id)
    expect(ownerView.data.find(t => t.id === task.id).done).toBe(false)
  })

  test('публичный PATCH задачи другого (не шаред) списка по токену → 404 (сценарий 22)', async () => {
    const { token, second } = await setupSharedUser('othertodo')
    const { data: share } = await api.createShare(second.id, 'edit', token)
    // Задача в ДРУГОМ списке того же юзера (не в шаред-списке)
    const { data: other } = await api.createTodo('чужая задача', token, undefined) // дефолтный список
    expect((await api.publicUpdateTodo(share.share_token, other.id, { done: true })).status).toBe(404)
    expect((await api.publicRemoveTodo(share.share_token, other.id)).status).toBe(404)
  })

  test('публичные мутации по мусорному токену → 404', async () => {
    expect((await api.publicAddTodo('musor', 'текст')).status).toBe(404)
    expect((await api.publicUpdateTodo('musor', 1, { done: true })).status).toBe(404)
    expect((await api.publicRemoveTodo('musor', 1)).status).toBe(404)
  })
})