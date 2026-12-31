# syntax=docker/dockerfile:1
# Multi-stage Vite build served by lightweight Nginx Alpine on internal port 80.
# Non-root note: Official nginx:1.27-alpine runs its master process as root solely
# to bind internal port 80 (privileged <1024), while worker processes drop to `nginx`.
# This exception is documented in docs/decisions.md to honor the PRD internal port 80 contract.

FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts tailwind.config.ts postcss.config.js ./
COPY src ./src
RUN npm run build

FROM nginx:1.27-alpine AS runner
RUN apk upgrade --no-cache
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:80/ > /dev/null 2>&1 || exit 1

CMD ["nginx", "-g", "daemon off;"]
