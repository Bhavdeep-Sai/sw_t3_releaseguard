# ReleaseGuard — API Contract

> **Purpose:** Single coordination reference between Backend (`@eswars86`) and Frontend (`@Yashmieen`).  
> **Routing:** Externally accessible endpoints are served via Nginx at `http://localhost:8080/api/...` with the `/api/` prefix preserved and forwarded to `api:3000`.  
> **Status:** Health (F1), authentication (PR #23–#25), and monitoring dashboard UI (PR #27) are merged on `main`. Backend monitoring endpoints (F2 — issues #8 & #9) are **finalized here for implementation** matching `app/frontend/src/monitoring/monitoringApi.ts`.

---

## 1. Currently Implemented Endpoints

### 1.1 Backend API (`app/api/src/routes/health.ts`)

| Method | Path | Purpose | Status |
|---|---|---|---|
| `GET` | `/api/health` | Process liveness check | **Implemented (Phase 1)** |
| `GET` | `/api/ready` | Real PostgreSQL readiness check (`SELECT 1` with bounded timeout) | **Implemented (Phase 1)** |
| `GET` | `/api/status` | Authenticated monitoring dashboard status and incident summary | **Implemented (F2 monitoring)** |

#### `GET /api/health`
- **Request:** No body or query parameters.
- **Response (`200 OK`):**
```json
{
  "status": "healthy",
  "service": "releaseguard-api",
  "timestamp": "2026-12-21T09:47:18.907Z"
}
```

#### `GET /api/ready`
- **Request:** No body or query parameters.
- **Response (`200 OK` — PostgreSQL reachable):**
```json
{
  "status": "ready",
  "service": "releaseguard-api",
  "database": "connected",
  "timestamp": "2026-12-21T09:47:18.946Z"
}
```
- **Response (`503 Service Unavailable` — PostgreSQL unreachable or timed out):**
```json
{
  "status": "not_ready",
  "service": "releaseguard-api",
  "database": "disconnected",
  "timestamp": "2026-12-21T09:47:56.522Z"
}
```

#### Error Responses (`app/api/src/middleware/errorHandler.ts`)
- **Unknown route (`404 Not Found`):**
```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Route GET /api/example not found"
  },
  "timestamp": "2026-12-21T09:47:56.522Z"
}
```
- **Unhandled server error (`500 Internal Server Error`):**
```json
{
  "error": {
    "code": "INTERNAL_SERVER_ERROR",
    "message": "An unexpected internal error occurred."
  },
  "timestamp": "2026-12-21T09:47:56.522Z"
}
```

### 1.2 Internal Demo Service (`app/demo-service/src/index.ts`)

Internal only (`http://demo-service:8080` on `releaseguard-net`, **not** exposed on host):

| Method | Path | Purpose | Status |
|---|---|---|---|
| `GET` | `/live` | Process liveness probe used by Compose healthcheck | **Implemented (Phase 1)** |
| `GET` | `/health` | App-level health (`200` healthy / `503` faulty image) | **Implemented (Phase 1)** |
| `GET` | `/version` | Embedded release version (`1.0.0` in `good-v1`) | **Implemented (Phase 1)** |

### 1.3 Authentication API (`app/api/src/routes/auth.ts`)

All successful authentication responses use `{ "data": ... }`. Errors use the shared `{ "error": { "code", "message" }, "timestamp": "..." }` format. Requests that change authentication state (`POST`) must include an `Origin` header matching the request origin; cross-origin and missing-origin mutations receive `403`.

#### `POST /api/auth/register`
- **Request (`application/json`):**
```json
{
  "name": "Eswar",
  "email": "eswar@example.com",
  "password": "a password with 12+ chars"
}
```
- **Validation:** Name is trimmed and must contain 1–100 characters. Email is trimmed, lowercased, and must be a valid email address up to 320 characters. Password must be at least 12 characters and no more than 128 UTF-8 bytes.
- **Response (`201 Created`):**
```json
{
  "data": {
    "user": {
      "id": "cl...",
      "name": "Eswar",
      "email": "eswar@example.com",
      "createdAt": "2026-12-23T09:00:00.000Z"
    }
  }
}
```
- Registration does not automatically create a session; call login after registration.

#### `POST /api/auth/login`
- **Request (`application/json`):**
```json
{
  "email": "eswar@example.com",
  "password": "a password with 12+ chars"
}
```
- **Response (`200 OK`):** `{ "data": { "user": { "id", "name", "email", "createdAt" } } }` and a `Set-Cookie` session header.
- The cookie is named `releaseguard_session`; it is `HttpOnly`, `SameSite=Lax`, scoped to `/api`, and expires after seven days. The `Secure` attribute is enabled for HTTPS requests.
- Login is limited to 10 attempts per client IP per 15-minute window.

#### `GET /api/auth/me`
- **Request:** Send the session cookie returned by login.
- **Response (`200 OK`):** `{ "data": { "user": { "id", "name", "email", "createdAt" } } }`.
- **Response (`401 Unauthorized`):** `UNAUTHENTICATED` if the session is missing or invalid; `SESSION_EXPIRED` if it has expired.

#### `POST /api/auth/logout`
- **Request:** Send the session cookie and a matching `Origin` header.
- **Response (`200 OK`):** `{ "data": { "loggedOut": true } }`; deletes the server-side session and expires the cookie. Logout is idempotent.

#### Authentication errors

| Status | Error code | Meaning |
|---|---|---|
| `400` | `VALIDATION_ERROR` | Missing or invalid registration/login fields |
| `401` | `INVALID_CREDENTIALS` | Email or password is incorrect |
| `401` | `UNAUTHENTICATED` / `SESSION_EXPIRED` | No valid server-side session |
| `403` | `CSRF_ORIGIN_REQUIRED` / `CSRF_ORIGIN_INVALID` | Missing or cross-origin mutation request |
| `409` | `EMAIL_ALREADY_REGISTERED` | Email already exists |
| `429` | `RATE_LIMITED` | Login rate limit exceeded |
| `500` | `INTERNAL_SERVER_ERROR` | Unexpected backend or database failure |
| `503` | `AUTH_UNAVAILABLE` | Authentication database is not configured |

Password hashes use Node.js `scrypt` with a random salt. The cookie contains a cryptographically random session token; PostgreSQL stores only its SHA-256 hash. Password hashes and session tokens are never included in API responses or request logs.

### 1.4 Monitoring API (`app/api/src/routes/monitoring.ts`)

#### `GET /api/status`
- **Authentication:** Requires a valid `releaseguard_session` cookie when the API is configured with PostgreSQL. `/api/health` and `/api/ready` remain public for infrastructure checks.
- **Response (`200 OK`):**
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

---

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

```json
{
  "data": {
    "generatedAt": "2026-12-28T07:30:10.000Z",
    "pollIntervalSeconds": 10,
    "summary": {
      "totalServices": 1,
      "healthyServices": 1,
      "unhealthyServices": 0,
      "activeIncidents": 0
    },
    "services": [
      {
        "id": "demo-service",
        "name": "Demo Service",
        "currentStatus": "Healthy",
        "lastCheckedAt": "2026-12-28T07:30:08.120Z",
        "lastHttpStatus": 200,
        "lastLatencyMs": 14,
        "lastError": null,
        "consecutiveFailures": 0,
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
