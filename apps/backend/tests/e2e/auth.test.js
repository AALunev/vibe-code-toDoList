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