# ReleaseGuard — API Contract

> **Purpose:** Single coordination reference between Backend (`@eswars86`), Frontend (`@Yashmieen`), and DevOps/Integration (`@Bhavdeep-Sai`).  
> **Routing:** External requests go through Nginx at `http://localhost:8080/api/...` with the `/api/` prefix preserved and forwarded to `api:3000`.  
> **Source of truth:** Verified against actual code on `main` (`858dcac`): `app/api/src/routes/{health,auth,monitoring}.ts`, `app/api/prisma/schema.prisma`, and `app/frontend/src/monitoring/monitoringApi.ts`.

---

## 1. Implemented Endpoints

### 1.1 Infrastructure Health (`app/api/src/routes/health.ts`)

| Method | Path | Auth | Purpose | Status |
|---|---|---|---|---|
| `GET` | `/api/health` | Public | Process liveness probe | **Implemented (F1)** |
| `GET` | `/api/ready` | Public | Real PostgreSQL `SELECT 1` readiness check (bounded timeout) | **Implemented (F1)** |

- `GET /api/health` → `200 OK`: `{ "status": "healthy", "service": "releaseguard-api", "timestamp": "..." }`
- `GET /api/ready` → `200 OK`: `{ "status": "ready", "service": "releaseguard-api", "database": "connected", "timestamp": "..." }`
- `GET /api/ready` → `503 Service Unavailable`: `{ "status": "not_ready", "service": "releaseguard-api", "database": "disconnected", "timestamp": "..." }`

### 1.2 Authentication API (`app/api/src/routes/auth.ts`)

All successful auth responses use the **`{ "data": ... }`** envelope. Mutations (`POST`) enforce a matching `Origin` header (`403` on missing or cross-origin).

| Method | Path | Auth | Request Body | Success Response |
|---|---|---|---|---|
| `POST` | `/api/auth/register` | Public (same-origin) | `{ name, email, password }` | `201`: `{ "data": { "user": { id, name, email, createdAt } } }` |
| `POST` | `/api/auth/login` | Public (same-origin, rate-limited 10/15m) | `{ email, password }` | `200`: `{ "data": { "user": ... } }` + `Set-Cookie` |
| `GET` | `/api/auth/me` | Required | — | `200`: `{ "data": { "user": ... } }` |
| `POST` | `/api/auth/logout` | Same-origin | `{}` | `200`: `{ "data": { "loggedOut": true } }` |

- **Session cookie:** `releaseguard_session` — `HttpOnly; SameSite=Lax; Path=/api; Max-Age=604800` (`Secure` added on HTTPS). Widened to `Path=/api` so authenticated monitoring endpoints receive it.
- **Validation:** `name` 1–100 chars, valid `email` ≤ 320 chars, `password` ≥ 12 chars and ≤ 128 UTF-8 bytes.
- **Security:** `scrypt` salted password hashes; SHA-256 hashed session tokens in PostgreSQL (`sessions` table); Nginx sets `Cache-Control: no-store, no-cache, must-revalidate, private` and `Pragma: no-cache` on `/api/auth/`.

### 1.3 Monitoring & Incidents API (`app/api/src/routes/monitoring.ts`)

All monitoring endpoints are protected by `createAuthenticationMiddleware` (returning `401` with `UNAUTHENTICATED` or `SESSION_EXPIRED` when unauthenticated).

> **Envelope consistency note:** Unlike `/api/auth/*` (which wraps payloads in `{ "data": ... }`), the implemented monitoring endpoints return **bare JSON**. `app/frontend/src/monitoring/monitoringApi.ts` already accepts both `{ data: ... }` and bare JSON safely.

| Method | Path | Auth | Query Params | Success Response | Errors | Status |
|---|---|---|---|---|---|---|
| `GET` | `/api/status` | Required | None | Bare status & incident overview JSON | `401`, `500`, `503` | **Implemented (F2 — PR #29)** |
| `GET` | `/api/incidents` | Required | `?status=ACTIVE\|RESOLVED` (optional) | `{ "incidents": IncidentRecord[] }` (limit `100`) | `400`, `401`, `500`, `503` | **Implemented (F2 — PR #29)** |

#### `GET /api/status` (`200 OK`)

```json
{
  "generatedAt": "2026-12-28T07:30:10.000Z",
  "pollIntervalSeconds": 10,
  "timeoutMs": 2000,
  "summary": {
    "totalServices": 1,
    "healthyServices": 1,
    "unhealthyServices": 0,
    "unknownServices": 0,
    "activeIncidents": 0
  },
  "services": [
    {
      "id": "cl...",
      "name": "demo-service",
      "url": "http://demo-service:8080/health",
      "currentStatus": "Healthy",
      "consecutiveFailures": 0,
      "lastCheckedAt": "2026-12-28T07:30:08.120Z",
      "lastHttpStatus": 200,
      "lastLatencyMs": 12,
      "lastError": null,
      "activeIncident": null
    }
  ],
  "incidents": {
    "active": [],
    "recentlyResolved": []
  }
}
```

#### `IncidentRecord` Shape (`GET /api/status` and `GET /api/incidents`)

```json
{
  "id": "cl...",
  "serviceId": "cl...",
  "status": "ACTIVE",
  "openedAt": "2026-12-28T07:31:00.000Z",
  "closedAt": null,
  "failureCount": 3,
  "triggerError": "HTTP 503"
}
```

- `services[].currentStatus`: strictly `"Healthy" | "Unhealthy" | "Unknown"`. Reported as `"Unknown"` if never checked or if `lastCheckedAt` is older than **30 seconds** (stale detection).
- `incidents.recentlyResolved`: returns up to **20** most recent resolved incidents in `GET /api/status`.
- `incidents[].status`: strictly `"ACTIVE" | "RESOLVED"`.

### 1.4 Internal Demo Service (`app/demo-service/src/index.ts`)

Internal only (`http://demo-service:8080` on `releaseguard-net`, **not** published on host):

| Method | Path | Purpose | Status |
|---|---|---|---|
| `GET` | `/live` | Process liveness probe used by Compose healthcheck | **Implemented (F1)** |
| `GET` | `/health` | App-level health (`200` healthy / `503` faulty release image) | **Implemented (F1)** |
| `GET` | `/version` | Embedded release version (`1.0.0` in `good-v1`) | **Implemented (F1)** |

### 1.5 Shared Error Format

All API errors return:
```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable sanitized message."
  },
  "timestamp": "2026-12-28T07:31:00.000Z"
}
```

| Status | Codes | Meaning |
|---|---|---|
| `400` | `VALIDATION_ERROR` | Invalid query parameter or request body |
| `401` | `UNAUTHENTICATED`, `SESSION_EXPIRED`, `INVALID_CREDENTIALS` | Missing, expired, or invalid credentials/session |
| `403` | `CSRF_ORIGIN_REQUIRED`, `CSRF_ORIGIN_INVALID` | Missing or cross-origin `POST` mutation |
| `404` | `NOT_FOUND` | Unknown route |
| `409` | `EMAIL_ALREADY_REGISTERED` | Duplicate email on registration |
| `429` | `RATE_LIMITED` | Too many login attempts |
| `500` | `INTERNAL_SERVER_ERROR` | Unexpected backend or database error |
| `503` | `AUTH_UNAVAILABLE`, `MONITORING_UNAVAILABLE` | Required DB/service subsystem not configured |

---

## 2. Database Models (`app/api/prisma/schema.prisma`)

- `SystemMeta` (`system_meta`) — minimal infrastructure metadata
- `User` (`users`) — registered accounts (`scrypt` hash)
- `Session` (`sessions`) — SHA-256 hashed session tokens with expiry
- `MonitoredService` (`monitored_services`) — allowlisted HTTP endpoints, latest status snapshot, `consecutiveFailures`
- `HealthCheck` (`health_checks`) — append-only check history (`status`, `httpStatus`, `latencyMs`, `errorMessage`)
- `Incident` (`incidents`) — `ACTIVE` / `RESOLVED` incidents with `openedAt`, `closedAt`, `failureCount`, `triggerError`

---

## 3. Missing / Planned Endpoints

Not yet implemented in `app/api/src/routes/`:

| Method | Path | Auth | Purpose | Status |
|---|---|---|---|---|
| `GET` | `/api/services` | Required | Standalone list of configured allowlisted services (currently embedded in `GET /api/status`) | **Planned (optional for F2)** |
| `GET` | `/api/services/:id/checks` | Required | Paginated check history (`?limit=50`, max `200`) for F4 baseline verification | **Planned (F2 / F4)** |
| `GET` | `/api/releases` | Required | Read-only versioned release metadata for F5 rollback reference | **Planned (F5)** |

---

## 4. Frontend Integration Notes (`@Yashmieen`)

- `app/frontend/src/monitoring/monitoringApi.ts` already parses `GET /api/status` cleanly (bare JSON or `{ data }`), sends `credentials: "same-origin"`, sets `cache: "no-store"`, and handles `401` via `onSessionExpired()`.
- **Optional UI improvement:** Backend already returns `summary.unknownServices`; `App.tsx` currently renders 4 summary cards (`Total services`, `Healthy`, `Unhealthy`, `Active incidents`).
- Never read or store the `HttpOnly` cookie in JavaScript.
- Do not use mock data as real monitoring status.

---

## 5. Security, Architecture & CI Alignment

- **Five-service architecture preserved:** Scheduled monitoring runs inside `api` (`10s` interval, `2s` timeout, max `3` concurrent checks). No separate worker container is added.
- **SSRF protection:** Configured solely via operator env `MONITOR_ALLOWLIST` (default `http://demo-service:8080/health`, max `3` canonical HTTP(S) URLs, not writable via API). Redirects are rejected and errors are sanitized.
- **Secrets:** Never embed credentials in allowlist URLs, logs, or API error payloads.
- **Docker Compose:** `docker-compose.yml` passes `MONITOR_ALLOWLIST` to `api` and keeps only `nginx` (`127.0.0.1:8080:80`) published.
- **CI (Issue #11):** `.github/workflows/ci.yml` runs migrations on disposable PostgreSQL, backend/frontend lint/build/tests, demo-service build, and Compose config validation. Remaining F3 items: Hadolint, `docker compose build`, full 5-service Compose startup + smoke tests through Nginx, failure log artifact upload, container cleanup, and deliberately faulty PR test.
- **PRD scope note:** Authentication remains a mentor-directed addition relative to PRD v1.3 (`docs/PRD.md`); formal PRD approval update remains pending documentation.
