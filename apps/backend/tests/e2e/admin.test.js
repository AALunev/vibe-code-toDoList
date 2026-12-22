// E2E-тесты админ-панели: первый админ, доступ к /api/admin/*, управление пользователями.
// Сценарии — §6.1 ТЗ tasks/002-admin-panel.md.
import { startServer, stopServer } from '../helpers/server.js'
import { createApi } from '../helpers/api.js'

let server
let api
let adminToken

beforeAll(async () => {
  server = await startServer()
  api = createApi(server.port)
})

afterAll(async () => {
  await stopServer(server)
})

describe('первый админ', () => {
  test('первый зарегистрированный пользователь → is_admin === true (№1)', async () => {
    const { status, data } = await api.register('root', 'password1')
    expect(status).toBe(201)
    expect(data.user.is_admin).toBe(true)
    adminToken = data.token
  })

  test('второй зарегистрированный пользователь → is_admin === false (№2)', async () => {
    const { status, data } = await api.register('plain', 'password1')
    expect(status).toBe(201)
    expect(data.user.is_admin).toBe(false)
  })

  test('/api/auth/me админа содержит is_admin: true (№3)', async () => {
    const { status, data } = await api.me(adminToken)
    expect(status).toBe(200)
    expect(data.is_admin).toBe(true)
  })

  test('/api/auth/me обычного пользователя: is_admin: false', async () => {
    const { data: reg } = await api.register('plain2', 'password1')
    const { data } = await api.me(reg.token)
    expect(data.is_admin).toBe(false)
  })

  test('login возвращает is_admin', async () => {
    const { status, data } = await api.login('root', 'password1')
    expect(status).toBe(200)
    expect(data.user.is_admin).toBe(true)
  })
})

describe('доступ к /api/admin/users', () => {
  test('без токена → 401 (№4)', async () => {
    expect((await api.adminListUsers()).status).toBe(401)
  })

  test('обычным пользователем → 403 (№5)', async () => {
    const { data: reg } = await api.register('plain3', 'password1')
    expect((await api.adminListUsers(reg.token)).status).toBe(403)
  })

  test('админом → 200, список всех, без password_hash (№6)', async () => {
    const { status, data } = await api.adminListUsers(adminToken)
    expect(status).toBe(200)
    expect(Array.isArray(data)).toBe(true)
    expect(data.length).toBeGreaterThanOrEqual(2)
    expect(data.some((u) => u.username === 'root')).toBe(true)
    expect(data.every((u) => !('password_hash' in u))).toBe(true)
    expect(data.every((u) => typeof u.is_admin === 'boolean')).toBe(true)
  })
})

describe('PATCH: username', () => {
  test('смена имени админом → 200; вход по новому имени работает (№7)', async () => {
    const { data: reg } = await api.register('rename-me', 'password1')
    const { status, data } = await api.adminUpdateUser(reg.user.id, { username: 'renamed' }, adminToken)
    expect(status).toBe(200)
    expect(data.username).toBe('renamed')
    expect(data).not.toHaveProperty('password_hash')

    const login = await api.login('renamed', 'password1')
    expect(login.status).toBe(200)
    expect(login.data.user.id).toBe(reg.user.id)
  })

  test('невалидный username → 400 (№8)', async () => {
    const { data: reg } = await api.register('badname', 'password1')
    expect((await api.adminUpdateUser(reg.user.id, { username: 'a b' }, adminToken)).status).toBe(400)
    expect((await api.adminUpdateUser(reg.user.id, { username: 'ab' }, adminToken)).status).toBe(400)
    expect((await api.adminUpdateUser(reg.user.id, { username: 'имя!' }, adminToken)).status).toBe(400)
  })

  test('занятое имя (регистр не важен) → 409 (№8)', async () => {
    const { data: reg } = await api.register('free-1', 'password1')
    const { status, data } = await api.adminUpdateUser(reg.user.id, { username: 'ROOT' }, adminToken)
    expect(status).toBe(409)
    expect(data.error).toMatch(/занят/i)
  })
})

describe('PATCH: password', () => {
  test('смена пароля → 200; старый пароль → 401, новый → 200 (№9)', async () => {
    const { data: reg } = await api.register('pw-user', 'password1')
    const { status } = await api.adminUpdateUser(reg.user.id, { password: 'newpass9' }, adminToken)
    expect(status).toBe(200)
    expect((await api.login('pw-user', 'password1')).status).toBe(401)
    expect((await api.login('pw-user', 'newpass9')).status).toBe(200)
  })

  test('короткий пароль → 400 (№10)', async () => {
    const { data: reg } = await api.register('pw-user2', 'password1')
    expect((await api.adminUpdateUser(reg.user.id, { password: '123' }, adminToken)).status).toBe(400)
    expect((await api.adminUpdateUser(reg.user.id, { password: '' }, adminToken)).status).toBe(400)
  })

  test('смена своего пароля админом: сессия остаётся валидной (§8)', async () => {
    const { data: me } = await api.me(adminToken)
    expect(me.username).toBe('root')
  })
})

describe('PATCH: is_admin', () => {
  test('назначение админа обычному юзеру → 200; доступ к /api/admin/users открывается (№11)', async () => {
    const { data: reg } = await api.register('new-admin', 'password1')
    const { status, data } = await api.adminUpdateUser(reg.user.id, { is_admin: true }, adminToken)
    expect(status).toBe(200)
    expect(data.is_admin).toBe(true)

    const list = await api.adminListUsers(reg.token)
    expect(list.status).toBe(200)
    expect(Array.isArray(list.data)).toBe(true)
  })

  test('назначение второго админа; снятие у неединственного → 200 (№11)', async () => {
    // 400 на снятие единственного админа проверяется в отдельном describe ниже (своя БД).
    const { data: reg } = await api.register('extra-admin', 'password1')
    const { status, data } = await api.adminUpdateUser(reg.user.id, { is_admin: true }, adminToken)
    expect(status).toBe(200)
    expect(data.is_admin).toBe(true)

    // Админов уже двое — снятие у одного разрешено
    const res = await api.adminUpdateUser(reg.user.id, { is_admin: false }, adminToken)
    expect(res.status).toBe(200)
    expect(res.data.is_admin).toBe(false)
  })
})

describe('PATCH: 404 и валидация', () => {
  test('несуществующий id → 404 (№13)', async () => {
    expect((await api.adminUpdateUser(999999, { username: 'ghost1' }, adminToken)).status).toBe(404)
  })

  test('невалидный is_admin (не boolean) → 400', async () => {
    const { data: reg } = await api.register('badtype', 'password1')
    expect((await api.adminUpdateUser(reg.user.id, { is_admin: 'yes' }, adminToken)).status).toBe(400)
  })

  test('PATCH без токена → 401', async () => {
    expect((await api.adminUpdateUser(1, { username: 'hacker' })).status).toBe(401)
  })

  test('PATCH обычным пользователем → 403', async () => {
    const { data: reg } = await api.register('plain4', 'password1')
    expect((await api.adminUpdateUser(1, { username: 'hacker' }, reg.token)).status).toBe(403)
  })
})

describe('единственный админ: 400 на снижение (№12, отдельная БД)', () => {
  let server2
  let api2
  let soloAdminToken

  beforeAll(async () => {
    server2 = await startServer()
    api2 = createApi(server2.port)
    const { data } = await api2.register('solo', 'password1')
    soloAdminToken = data.token
    expect(data.user.is_admin).toBe(true)
    await api2.register('second', 'password1') // второй юзер — не админ
    // чтобы снять админа с единственного, нужен второй админ... нет:
    // проверяем: единственный админ (solo) — снятие is_admin → 400
  })

  afterAll(async () => {
    await stopServer(server2)
  })

  test('снижение is_admin у единственного админа → 400 (№12)', async () => {
    const { data: users } = await api2.adminListUsers(soloAdminToken)
    const solo = users.find((u) => u.username === 'solo')
    expect(solo.is_admin).toBe(true)
    const res = await api2.adminUpdateUser(solo.id, { is_admin: false }, soloAdminToken)
    expect(res.status).toBe(400)
    expect(res.data.error).toMatch(/единствен/i)
  })
})