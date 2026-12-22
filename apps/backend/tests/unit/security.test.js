// Unit-тесты: чистая логика безопасности (без БД и сети).
import { hashPassword, verifyPassword, USERNAME_RE } from '../../src/security.js'

describe('hashPassword / verifyPassword', () => {
  test('верифицирует правильный пароль', () => {
    const stored = hashPassword('secret123')
    expect(verifyPassword('secret123', stored)).toBe(true)
  })

  test('отклоняет неправильный пароль', () => {
    const stored = hashPassword('secret123')
    expect(verifyPassword('wrong-password', stored)).toBe(false)
  })

  test('одинаковый пароль даёт разный хеш (соль случайна)', () => {
    expect(hashPassword('same')).not.toBe(hashPassword('same'))
  })

  test('формат хеша: salt:hash (hex)', () => {
    expect(hashPassword('x').match(/^[0-9a-f]+:[0-9a-f]+$/)).not.toBeNull()
  })

  test('мусор в хеше → false, без исключения', () => {
    expect(verifyPassword('x', '')).toBe(false)
    expect(verifyPassword('x', 'no-colons')).toBe(false)
  })
})

describe('USERNAME_RE', () => {
  test.each(['abc', 'user_name', 'user-1', 'A.B_c-9', 'a'.repeat(32)])('валидный: %s', (u) => {
    expect(USERNAME_RE.test(u)).toBe(true)
  })

  test.each(['ab', 'ab c', 'имя', 'a@b.c', 'a'.repeat(33), ''])('невалидный: %j', (u) => {
    expect(USERNAME_RE.test(u)).toBe(false)
  })
})