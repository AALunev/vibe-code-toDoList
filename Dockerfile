# ---- Stage 1: build frontend ----
FROM node:24-alpine AS build
WORKDIR /app

COPY apps/frontend/package.json apps/frontend/package-lock.json ./
RUN npm ci

COPY apps/frontend/index.html apps/frontend/vite.config.js ./
COPY apps/frontend/src ./src
RUN npm run build

# ---- Stage 2: runtime — один образ: Express (/api) + статика фронтенда ----
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY apps/backend/package.json apps/backend/package-lock.json ./
RUN npm ci --omit=dev

COPY apps/backend/src ./src
COPY --from=build /app/dist ./public

ENV PORT=3000 \
    DB_PATH=/data/todos.db \
    PUBLIC_DIR=/app/public
EXPOSE 3000

CMD ["node", "src/server.js"]