# syntax=docker/dockerfile:1
# Controlled ReleaseGuard demonstration application.
# Release identity and health mode are baked at build time so healthy and faulty
# releases use genuinely distinct versioned images.

FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci
COPY src ./src
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app

RUN apk upgrade --no-cache && \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

ARG APP_VERSION=1.0.0
ARG RELEASE_HEALTH_MODE=healthy
ENV NODE_ENV=production
ENV PORT=8080
ENV APP_VERSION=${APP_VERSION}
ENV RELEASE_HEALTH_MODE=${RELEASE_HEALTH_MODE}

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package.json ./package.json

USER node
EXPOSE 8080

# Liveness check uses /live (NOT /health) so future controlled faulty releases
# can return HTTP 503 on /health while remaining running for monitoring and rollback demos.
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/live > /dev/null 2>&1 || exit 1

CMD ["node", "dist/index.js"]
