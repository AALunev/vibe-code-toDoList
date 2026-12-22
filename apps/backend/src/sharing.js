import crypto from 'node:crypto'

// ---------- Логика шаринга (чистые функции, покрыты unit-тестами) ----------

// Токен шаринга: 16 случайных байт → 32 hex-символа (как сессии, но короче; URL-безопасен)
export function generateShareToken() {
  return crypto.randomBytes(16).toString('hex')
}

export const SHARE_MODES = ['view', 'edit']

export function isValidShareMode(mode) {
  return SHARE_MODES.includes(mode)
}