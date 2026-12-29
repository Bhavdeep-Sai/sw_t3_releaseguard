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
  "data": {
    "generatedAt": "2026-12-24T10:00:00.000Z",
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
        "lastCheckedAt": "2026-12-24T10:00:00.000Z",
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
}
```
- `currentStatus` is `Unknown` until a result exists and whenever the last check is older than 30 seconds; otherwise it is `Healthy` or `Unhealthy`.
- Services are seeded from the explicit `MONITOR_ALLOWLIST` configuration (default: `http://demo-service:8080/health`). It accepts at most three canonical HTTP(S) URLs and is not writable through an API. Configured endpoints are checked every 10 seconds with a two-second timeout; redirects are rejected, and connection errors are stored only as sanitized messages.
- Health results and the service's latest status, response time, and error are persisted in PostgreSQL. An incident opens after three consecutive failures and resolves on recovery.
- `503 Service Unavailable` uses the common error envelope with code `MONITORING_UNAVAILABLE` when monitoring is not configured. Unexpected database query failures use the common `500 INTERNAL_SERVER_ERROR` envelope.

#### `IncidentRecord` Shape (`GET /api/status` and `GET /api/incidents`)

## 2. Finalized F2 Monitoring Endpoints

> Monitoring responses follow the finalized frontend contract and use the `{ "data": ... }` envelope. All monitoring endpoints require a valid session when authentication is configured; `GET /api/health` and `GET /api/ready` remain public.

### Endpoint Summary

| Method | Path | Auth | Purpose | Status |
|---|---|---|---|---|
| `GET` | `/api/status` | Required | Dashboard overview consumed by `monitoringApi.ts` | **Implemented** |
| `GET` | `/api/services` | Required | List configured allowlisted services (max 3) | **Implemented (#8)** |
| `GET` | `/api/services/:id/checks` | Required | Recent health check history (`?limit=50`, max `200`) | **Implemented (#8)** |
| `GET` | `/api/incidents` | Required | List incidents (optional `?status=ACTIVE\|RESOLVED`) | **Implemented (#9)** |
| `GET` | `/api/releases` | Required | List recorded versioned release metadata (F5 reference) | **Planned (F5)** |

### `GET /api/status` (Exact Response Shape)

Successful monitoring responses use the standard `{ "data": ... }` envelope:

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

`/api/services` returns `{ "data": { "services": [...] } }` with enabled service status and latest result fields. `/api/services/:id/checks` returns `{ "data": { "serviceId": "...", "checks": [...] } }`; `limit` defaults to 50 and accepts integers from 1 to 200. Missing or disabled services return 404, and invalid limits return 400.

An incident opens after three consecutive failed checks and resolves on recovery. Errors use `{ "error": { "code", "message" }, "timestamp" }` and never include credentials, connection strings, or raw stack traces.

### Security & SSRF Requirements (Endpoint Allowlist)

- **Five-service architecture preserved:** The scheduled monitoring loop runs **inside `api`** (`10s` interval, `2s` timeout, max `3` concurrent checks). Do not add a separate monitoring worker container.
- **Explicit operator allowlist only:** Configure via `MONITOR_ALLOWLIST` (comma-separated, max **3** approved HTTP endpoints; initial target: `http://demo-service:8080/health`).
- Reject private IP literals, localhost, and internal hostnames except the exact built-in Compose endpoint above. Check only URLs that exactly match an allowlist entry; no API accepts a target URL.
- Allow only canonical HTTP(S) endpoints without credentials, queries, or fragments; reject redirects.
- Store sanitized failure messages such as `"Request timed out"`, `"HTTP 503"`, or `"Connection failed"`.

### Authentication integration notes

- Frontend requests use same-origin relative URLs and `credentials: "same-origin"`; do not read or store the HttpOnly cookie in JavaScript.
- The browser supplies the `Origin` header for `POST` requests. Do not proxy authentication requests through a different origin.
- Frontend registration returns a public user but does not create a session; users must sign in after registering.
- Application-wide session state, loading/error handling, expired-session notice, protected route redirects (`/` ↔ `/login`, `/register`), and logout are implemented in `app/frontend/src/RootApplication.tsx` and `app/frontend/src/App.tsx` (merged in PR #25).
- Nginx sets `Cache-Control: no-store, no-cache, must-revalidate, private` and `Pragma: no-cache` on `/api/auth/`.
- Authentication remains a scope addition relative to PRD v1.3 F8; issue #4 describes it as mentor-directed, while the PRD retains its approval-pending status. Formal scope approval documentation remains pending.
