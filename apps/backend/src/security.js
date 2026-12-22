import crypto from 'node:crypto'

// ---------- Пароли (scrypt из node:crypto, без нативных зависимостей) ----------
export const SCRYPT_OPTS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }

export const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/

export function hashPassword(password) {
  const salt = crypto.randomBytes(16)
  const hash = crypto.scryptSync(password, salt, 64, SCRYPT_OPTS)
  return `${salt.toString('hex')}:${hash.toString('hex')}`
}

export function verifyPassword(password, stored) {
  const [saltHex, hashHex] = String(stored).split(':')
  if (!saltHex || !hashHex) return false
  const candidate = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), Buffer.from(hashHex, 'hex').length, SCRYPT_OPTS)
  return crypto.timingSafeEqual(Buffer.from(hashHex, 'hex'), candidate)
}