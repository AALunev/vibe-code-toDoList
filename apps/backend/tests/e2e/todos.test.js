// E2E-тесты задач: создание, отметка о выполнении, персональность, удаление.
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

describe('задачи: доступ', () => {
  test('список без токена → 401', async () => {
    expect((await api.listTodos()).status).toBe(401)
  })

  test('создание без токена → 401', async () => {
    expect((await api.createTodo('x')).status).toBe(401)
  })
})

describe('задачи: создание', () => {
  test('создание → 201, задача с done=false', async () => {
    const token = await registerUser('creator')
    const { status, data } = await api.createTodo('купить молоко', token)
    expect(status).toBe(201)
    expect(data.text).toBe('купить молоко')
    expect(data.done).toBe(false)
    expect(typeof data.id).toBe('number')
  })

  test('пустой/пробельный текст → 400', async () => {
    const token = await registerUser('creator2')
    expect((await api.createTodo('', token)).status).toBe(400)
    expect((await api.createTodo('   ', token)).status).toBe(400)
  })

  test('созданная задача появляется в списке', async () => {
    const token = await registerUser('lister')
    await api.createTodo('задача №1', token)
    const { status, data } = await api.listTodos(token)
    expect(status).toBe(200)
    expect(Array.isArray(data)).toBe(true)
    expect(data.some((t) => t.text === 'задача №1')).toBe(true)
  })
})

describe('задачи: отметка о выполнении', () => {
  test('PATCH done=true → done=true', async () => {
    const token = await registerUser('doer')
    const { data: created } = await api.createTodo('сделать тесты', token)
    const { status, data } = await api.updateTodo(created.id, { done: true }, token)
    expect(status).toBe(200)
    expect(data.done).toBe(true)
    expect(data.text).toBe('сделать тесты')
  })

  test('done можно снять обратно (done=false)', async () => {
    const token = await registerUser('doer2')
    const { data: created } = await api.createTodo('временная', token)
    await api.updateTodo(created.id, { done: true }, token)
    const { data } = await api.updateTodo(created.id, { done: false }, token)
    expect(data.done).toBe(false)
  })

  test('done не-булево → 400', async () => {
    const token = await registerUser('doer3')
    const { data: created } = await api.createTodo('x', token)
    expect((await api.updateTodo(created.id, { done: 'yes' }, token)).status).toBe(400)
  })

  test('редактирование текста сохраняет done', async () => {
    const token = await registerUser('doer4')
    const { data: created } = await api.createTodo('старый текст', token)
    await api.updateTodo(created.id, { done: true }, token)
    const { data } = await api.updateTodo(created.id, { text: 'новый текст' }, token)
    expect(data.text).toBe('новый текст')
    expect(data.done).toBe(true)
  })

  test('пустой текст при редактировании → 400', async () => {
    const token = await registerUser('doer5')
    const { data: created } = await api.createTodo('x', token)
    expect((await api.updateTodo(created.id, { text: '  ' }, token)).status).toBe(400)
  })
})

describe('задачи: изоляция пользователей и удаление', () => {
  test('чужая задача не видна и недоступна → 404', async () => {
    const t1 = await registerUser('owner')
    const t2 = await registerUser('intruder')
    const { data: created } = await api.createTodo('секрет', t1)

    const list = await api.listTodos(t2)
    expect(list.data.some((t) => t.id === created.id)).toBe(false)
    expect((await api.updateTodo(created.id, { done: true }, t2)).status).toBe(404)
    expect((await api.deleteTodo(created.id, t2)).status).toBe(404)
  })

  test('владелец может удалить свою задачу → 204', async () => {
    const token = await registerUser('deleter')
    const { data: created } = await api.createTodo('временная', token)
    expect((await api.deleteTodo(created.id, token)).status).toBe(204)
    expect((await api.listTodos(token)).data.some((t) => t.id === created.id)).toBe(false)
    expect((await api.deleteTodo(created.id, token)).status).toBe(404)
  })

  test('очистка выполненных удаляет только done-задачи', async () => {
    const token = await registerUser('cleaner')
    const a = await api.createTodo('активная', token)
    const b = await api.createTodo('выполненная', token)
    await api.updateTodo(b.data.id, { done: true }, token)

    const { status, data } = await api.clearDone(token)
    expect(status).toBe(200)
    expect(data.deleted).toBe(1)

    const list = await api.listTodos(token)
    expect(list.data.some((t) => t.id === a.data.id)).toBe(true)
    expect(list.data.some((t) => t.id === b.data.id)).toBe(false)
  })
})