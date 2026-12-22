// Unit-тесты: чистая логика шаринга (без БД и сети) — сценарий 24 ТЗ 004.
import { generateShareToken, isValidShareMode, SHARE_MODES } from '../../src/sharing.js'

describe('generateShareToken', () => {
  test('32 hex-символа', () => {
    const token = generateShareToken()
    expect(typeof token).toBe('string')
    expect(token).toMatch(/^[0-9a-f]{32}$/)
    expect(token.length).toBe(32)
  })

  test('не повторяется между вызовами', () => {
    const tokens = new Set()
    for (let i = 0; i < 1000; i++) tokens.add(generateShareToken())
    expect(tokens.size).toBe(1000)
  })
})

describe('isValidShareMode', () => {
  test('принимает только view/edit', () => {
    expect(isValidShareMode('view')).toBe(true)
    expect(isValidShareMode('edit')).toBe(true)
    expect(isValidShareMode('foo')).toBe(false)
    expect(isValidShareMode('VIEW')).toBe(false)
    expect(isValidShareMode(undefined)).toBe(false)
    expect(isValidShareMode(null)).toBe(false)
    expect(SHARE_MODES).toEqual(['view', 'edit'])
  })
})