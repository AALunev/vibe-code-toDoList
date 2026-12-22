// E2E-тесты аутентификации: реальный серверный процесс + HTTP.
// Каждый файл получает свой сервер и свою временную SQLite.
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

describe('регистрация', () => {
  test('успешная регистрация → 201, token + user', async () => {
    const { status, data } = await api.register('alice', 'password1')
    expect(status).toBe(201)
    expect(typeof data.token).toBe('string')
    expect(data.token).toHaveLength(64)
    expect(data.user.username).toBe('alice')
    expect(data.user.id).toBeGreaterThan(0)
    expect(data.user).not.toHaveProperty('password_hash')
  })

  test('короткий пароль → 400', async () => {
    const { status, data } = await api.register('bob', '123')
    expect(status).toBe(400)
    expect(data.error).toMatch(/password/)
  })

  test('невалидный username → 400', async () => {
    const { status } = await api.register('a b', 'password1')
    expect(status).toBe(400)
  })

  test('занятое имя (регистр не важен) → 409', async () => {
    await api.register('carol', 'password1')
    const { status, data } = await api.register('CAROL', 'password1')
    expect(status).toBe(409)
    expect(data.error).toMatch(/занят/i)
  })
})

describe('вход', () => {
  test('успешный вход → 200, token + user', async () => {
    await api.register('dave', 'password1')
    const { status, data } = await api.login('dave', 'password1')
    expect(status).toBe(200)
    expect(typeof data.token).toBe('string')
    expect(data.user.username).toBe('dave')
  })

  test('неверный пароль → 401', async () => {
    const { status } = await api.login('dave', 'wrong-pass')
    expect(status).toBe(401)
  })

  test('несуществующий пользователь → 401', async () => {
    const { status } = await api.login('ghost-user', 'password1')
    expect(status).toBe(401)
  })
})

describe('сессии', () => {
  test('/api/auth/me с токеном возвращает пользователя', async () => {
    const { data: reg } = await api.register('erin', 'password1')
    const { status, data } = await api.me(reg.token)
    expect(status).toBe(200)
    expect(data.username).toBe('erin')
  })

  test('/api/auth/me без токена → 401', async () => {
    expect((await api.me()).status).toBe(401)
  })

  test('/api/auth/me с мусорным токеном → 401', async () => {
    expect((await api.me('deadbeef')).status).toBe(401)
  })

  test('logout убивает сессию: 204, затем me → 401', async () => {
    const { data: reg } = await api.register('frank', 'password1')
    expect((await api.logout(reg.token)).status).toBe(204)
    expect((await api.me(reg.token)).status).toBe(401)
  })
})

describe('смена пароля', () => {
  // №1: без токена → 401
  test('смена пароля без токена → 401', async () => {
    const { status } = await api.changePassword('password1', 'newpassword1')
    expect(status).toBe(401)
  })

  test('смена пароля с мусорным токеном → 401', async () => {
    const { status } = await api.changePassword('password1', 'newpassword1', 'deadbeef')
    expect(status).toBe(401)
  })

  // №3: невалидный newPassword → 400 (короткий / не строка / отсутствует)
  test('newPassword короче 6 символов → 400', async () => {
    const { data: reg } = await api.register('gina', 'password1')
    const { status, data } = await api.changePassword('password1', '123', reg.token)
    expect(status).toBe(400)
    expect(data.error).toMatch(/newPassword/)
  })

  test('newPassword не строка → 400', async () => {
    const { data: reg } = await api.register('hank', 'password1')
    expect((await api.changePassword('password1', 123456, reg.token)).status).toBe(400)
    expect((await api.changePassword('password1', null, reg.token)).status).toBe(400)
  })

  test('newPassword отсутствует → 400', async () => {
    const { data: reg } = await api.register('ivan', 'password1')
    expect((await api.changePassword('password1', undefined, reg.token)).status).toBe(400)
  })

  // №2: неверный currentPassword → 401
  test('неверный currentPassword → 401', async () => {
    const { data: reg } = await api.register('judy', 'password1')
    const { status, data } = await api.changePassword('wrong-pass', 'newpassword1', reg.token)
    expect(status).toBe(401)
    expect(data.error).toMatch(/пароль/i)
  })

  test('currentPassword отсутствует → 401', async () => {
    const { data: reg } = await api.register('ken', 'password1')
    expect((await api.changePassword(undefined, 'newpassword1', reg.token)).status).toBe(401)
  })

  // №4–8: успешная смена + инвалидация других сессий
  test('успешная смена → 200 {ok:true}; старый пароль отклоняется, новый работает', async () => {
    const { data: reg } = await api.register('lara', 'password1')
    const { status, data } = await api.changePassword('password1', 'newpassword2', reg.token)
    expect(status).toBe(200)
    expect(data).toEqual({ ok: true })

    // №5: вход со старым паролем → 401
    expect((await api.login('lara', 'password1')).status).toBe(401)
    // №6: вход с новым паролем → 200 + токен
    const login = await api.login('lara', 'newpassword2')
    expect(login.status).toBe(200)
    expect(typeof login.data.token).toBe('string')
  })

  test('после смены текущая сессия жива (me старым токеном → 200)', async () => {
    const { data: reg } = await api.register('mona', 'password1')
    expect((await api.changePassword('password1', 'newpassword2', reg.token)).status).toBe(200)
    // №7
    const me = await api.me(reg.token)
    expect(me.status).toBe(200)
    expect(me.data.username).toBe('mona')
  })

  test('после смены другие сессии пользователя убиваются (me её токеном → 401)', async () => {
    const { data: reg } = await api.register('nick', 'password1')
    const second = await api.login('nick', 'password1') // вторая сессия (другое устройство)
    expect(second.status).toBe(200)

    expect((await api.changePassword('password1', 'newpassword2', reg.token)).status).toBe(200)
    // №8: сессия, с которой меняли пароль, жива; вторая — мертва
    expect((await api.me(reg.token)).status).toBe(200)
    expect((await api.me(second.data.token)).status).toBe(401)
  })
})