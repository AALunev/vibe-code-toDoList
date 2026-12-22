// E2E-тесты списков: дефолтный список, CRUD, изоляция, бэкфилл (косвенно), list_id у todos.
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

describe('списки: дефолтный список и бэкфилл', () => {
  test('регистрация → у юзера автоматически есть список «Мои задачи» (сценарий 1)', async () => {
    const token = await registerUser('defaultlist')
    const { status, data } = await api.listLists(token)
    expect(status).toBe(200)
    expect(Array.isArray(data)).toBe(true)
    expect(data.length).toBe(1)
    expect(data[0].name).toBe('Мои задачи')
    expect(data[0].share_token).toBeNull()
    expect(data[0].share_mode).toBeNull()
  })

  test('все задачи без list_id попадают в дефолтный список — косвенная проверка бэкфилла (сценарий 2)', async () => {
    const token = await registerUser('backfill')
    const { data: lists } = await api.listLists(token)
    const defaultList = lists[0]
    const { data: todo } = await api.createTodo('старая задача', token) // без list_id
    expect(todo.list_id).toBe(defaultList.id)
    const { data: all } = await api.listTodos(token)
    expect(all[0].list_id).toBe(defaultList.id)
  })
})

describe('списки: создание', () => {
  test('валидное имя → 201, {id, name} (сценарий 3)', async () => {
    const token = await registerUser('creator-list')
    const { status, data } = await api.createList('Проект X', token)
    expect(status).toBe(201)
    expect(typeof data.id).toBe('number')
    expect(data.name).toBe('Проект X')
    expect(data.share_token).toBeNull()
  })

  test('имя с пробелами → trim сохраняется (сценарий 3)', async () => {
    const token = await registerUser('trim-list')
    const { status, data } = await api.createList('  Работа  ', token)
    expect(status).toBe(201)
    expect(data.name).toBe('Работа')
  })

  test('пустое имя / >64 символов / не строка → 400 (сценарий 4)', async () => {
    const token = await registerUser('badname')
    expect((await api.createList('', token)).status).toBe(400)
    expect((await api.createList('   ', token)).status).toBe(400)
    expect((await api.createList('x'.repeat(65), token)).status).toBe(400)
    expect((await api.createList(123, token)).status).toBe(400)
  })

  test('дубли имён допустимы (допущение ТЗ §10)', async () => {
    const token = await registerUser('dupnames')
    expect((await api.createList('Работа', token)).status).toBe(201)
    expect((await api.createList('Работа', token)).status).toBe(201)
  })

  test('без токена → 401 (сценарий 5)', async () => {
    expect((await api.listLists()).status).toBe(401)
    expect((await api.createList('без токена')).status).toBe(401)
    expect((await api.renameList(1, 'имя')).status).toBe(401)
    expect((await api.removeList(1)).status).toBe(401)
  })
})

describe('списки: переименование и удаление', () => {
  test('переименование своего списка → 200, новое имя (сценарий 6)', async () => {
    const token = await registerUser('renamer')
    const { data: created } = await api.createList('Старое имя', token)
    const { status, data } = await api.renameList(created.id, 'Новое имя', token)
    expect(status).toBe(200)
    expect(data.name).toBe('Новое имя')
  })

  test('переименование чужого/несуществующего списка → 404 (сценарий 7)', async () => {
    const t1 = await registerUser('owner1')
    const t2 = await registerUser('owner2')
    const { data: list } = await api.createList('Чужой', t1)
    expect((await api.renameList(list.id, 'Взлом', t2)).status).toBe(404)
    expect((await api.renameList(99999, 'Имя', t1)).status).toBe(404)
    expect((await api.renameList(list.id, '', t1)).status).toBe(400)
  })

  test('удаление списка с задачами → 204; задачи исчезают из GET /api/todos (сценарий 8)', async () => {
    const token = await registerUser('deleter')
    const { data: second } = await api.createList('Второй', token)
    await api.createTodo('задача внутри', token, second.id)
    const { data: before } = await api.listTodos(token)
    expect(before.some(t => t.text === 'задача внутри')).toBe(true)

    expect((await api.removeList(second.id, token)).status).toBe(204)
    const { data: after } = await api.listTodos(token)
    expect(after.some(t => t.text === 'задача внутри')).toBe(false)
    expect(after.every(t => t.list_id !== second.id)).toBe(true)
  })

  test('удаление единственного списка → 400 (сценарий 9)', async () => {
    const token = await registerUser('onlylist')
    const { data: lists } = await api.listLists(token)
    expect(lists.length).toBe(1)
    const { status, data } = await api.removeList(lists[0].id, token)
    expect(status).toBe(400)
    expect(data.error).toMatch(/единственный/)
  })

  test('удаление чужого списка → 404 (сценарий 7)', async () => {
    const t1 = await registerUser('owner3')
    const t2 = await registerUser('owner4')
    const { data: second } = await api.createList('Второй', t1)
    expect((await api.removeList(second.id, t2)).status).toBe(404)
  })

  test('удаление списка отзывает его шаринг (сценарий 23)', async () => {
    const token = await registerUser('sharedel')
    const { data: second } = await api.createList('Шаред-список', token)
    const { data: share } = await api.createShare(second.id, 'view', token)
    expect((await api.publicShare(share.share_token)).status).toBe(200)

    expect((await api.removeList(second.id, token)).status).toBe(204)
    expect((await api.publicShare(share.share_token)).status).toBe(404)
  })
})

describe('todos + list_id (обратная совместимость)', () => {
  test('GET /api/todos?list_id — только задачи одного списка (сценарий 10)', async () => {
    const token = await registerUser('filter')
    const { data: lists } = await api.listLists(token)
    const first = lists[0]
    const { data: second } = await api.createList('Второй', token)

    await api.createTodo('в первом', token, first.id)
    await api.createTodo('во втором', token, second.id)

    const { status, data } = await api.listTodos(token, second.id)
    expect(status).toBe(200)
    expect(data.every(t => t.list_id === second.id)).toBe(true)
    expect(data.some(t => t.text === 'во втором')).toBe(true)
    expect(data.some(t => t.text === 'в первом')).toBe(false)

    // Без list_id — все задачи (старое поведение)
    const all = await api.listTodos(token)
    expect(all.data.length).toBe(2)
  })

  test('чужой list_id в GET /api/todos → 404 (сценарий 10)', async () => {
    const t1 = await registerUser('iso1')
    const t2 = await registerUser('iso2')
    const { data: lists } = await api.listLists(t1)
    expect((await api.listTodos(t2, lists[0].id)).status).toBe(404)
  })

  test('POST /api/todos с list_id и без него (сценарий 11)', async () => {
    const token = await registerUser('postlist')
    const { data: lists } = await api.listLists(token)
    const { data: second } = await api.createList('Второй', token)

    const withList = await api.createTodo('с list_id', token, second.id)
    expect(withList.status).toBe(201)
    expect(withList.data.list_id).toBe(second.id)

    const withoutList = await api.createTodo('без list_id', token)
    expect(withoutList.status).toBe(201)
    expect(withoutList.data.list_id).toBe(lists[0].id) // самый старый список
  })

  test('POST /api/todos с чужим list_id → 404', async () => {
    const t1 = await registerUser('iso3')
    const t2 = await registerUser('iso4')
    const { data: lists } = await api.listLists(t1)
    expect((await api.createTodo('чужой', t2, lists[0].id)).status).toBe(404)
  })
})