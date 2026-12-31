# syntax=docker/dockerfile:1
# Main backend API Dockerfile (build context: app/)
# Builds and runs app/api/ (Node.js, Express, TypeScript, Prisma ORM) as non-root user `node`.

FROM node:22-alpine AS deps
WORKDIR /app/api
COPY api/package.json api/package-lock.json ./
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app/api
COPY --from=deps /app/api/node_modules ./node_modules
COPY api/package.json api/package-lock.json api/tsconfig.json ./
COPY api/prisma ./prisma
COPY api/src ./src
RUN npx prisma generate && npm run build

FROM node:22-alpine AS prod-deps
WORKDIR /app/api
COPY api/package.json api/package-lock.json ./
COPY api/prisma ./prisma
RUN npm ci --omit=dev && npx prisma generate

FROM node:22-alpine AS runner
WORKDIR /app/api
ENV NODE_ENV=production
ENV PORT=3000

RUN apk upgrade --no-cache && \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

COPY --from=prod-deps /app/api/node_modules ./node_modules
COPY --from=builder /app/api/dist ./dist
COPY --from=builder /app/api/prisma ./prisma
COPY api/scripts ./scripts
COPY --from=builder /app/api/package.json ./package.json

USER node
EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/ready > /dev/null 2>&1 || exit 1

CMD ["sh", "-c", "node scripts/migrate-deploy.mjs && exec node dist/index.js"]
