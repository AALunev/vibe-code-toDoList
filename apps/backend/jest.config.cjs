// Jest конфиг (CJS, т.к. пакет ESM). ESM-тесты запускаются через
// `node --experimental-vm-modules node_modules/jest/bin/jest.js` (см. scripts в package.json).
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.js'],
  // e2e-тесты поднимают реальный сервер и работают по сети — не тормозим таймауты
  testTimeout: 15000,
}