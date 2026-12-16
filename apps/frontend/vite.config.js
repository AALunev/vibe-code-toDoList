import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  server: {
    host: true, // доступен и из локальной сети
    port: 5173,
    // Локальная разработка: запросы /api проксируются на backend (порт 3001).
    // В проде всё раздаёт один Express-контейнер (см. Dockerfile), прокси не нужен.
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
})