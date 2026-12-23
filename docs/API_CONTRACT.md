# ReleaseGuard — API Contract

> **Purpose:** Single coordination reference between Backend (`@eswars86`) and Frontend (`@Yashmieen`).  
> **Routing:** Externally accessible endpoints are served via Nginx at `http://localhost:8080/api/...` with the `/api/` prefix preserved and forwarded to `api:3000`.  
> **Status:** Health and authentication endpoints are implemented on `main`; responsive login and registration pages and the typed frontend client are being delivered on `feat/auth-pages`. End-to-end authentication still depends on deployment with the backend and PostgreSQL.

---

## 1. Currently Implemented Endpoints

### 1.1 Backend API (`app/api/src/routes/health.ts`)

| Method | Path | Purpose | Status |
|---|---|---|---|
| `GET` | `/api/health` | Process liveness check | **Implemented (Phase 1)** |
| `GET` | `/api/ready` | Real PostgreSQL readiness check (`SELECT 1` with bounded timeout) | **Implemented (Phase 1)** |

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
- The cookie is named `releaseguard_session`; it is `HttpOnly`, `SameSite=Lax`, scoped to `/api/auth`, and expires after seven days. The `Secure` attribute is enabled for HTTPS requests.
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

---

## 2. Planned Endpoints (Not Yet Implemented)

> Final payload fields and query parameters below are **pending team agreement** between Backend (`@eswars86`) and Frontend (`@Yashmieen`) before Phase 2 implementation.

| Method | Path | Purpose | Request Format | Proposed Response | Error Codes | Status |
|---|---|---|---|---|---|---|
| `GET` | `/api/status` | Dashboard overview: summary counts, services, active & recently resolved incidents | None | `{ generatedAt, pollIntervalSeconds, timeoutMs, summary, services[], incidents: { active[], recentlyResolved[] } }` | `500`, `503` | **Planned (F2 — pending team agreement)** |
| `GET` | `/api/services` | List configured allowlisted services (max 3) | None | `{ services: [{ id, name, url, currentStatus, consecutiveFailures, lastCheckedAt, lastHttpStatus, lastLatencyMs, lastError }] }` | `500` | **Planned (F2 — pending team agreement)** |
| `GET` | `/api/services/:id/checks` | Recent health check history for a service | Query: `?limit=50` (max `200`) | `{ serviceId, checks: [{ id, checkedAt, status, httpStatus, latencyMs, errorMessage }] }` | `400`, `404`, `500` | **Planned (F2 — pending team agreement)** |
| `GET` | `/api/incidents` | List active and resolved incidents | Optional query: `?status=ACTIVE\|RESOLVED` | `{ incidents: [{ id, serviceId, status, openedAt, closedAt, failureCount, triggerError }] }` | `400`, `500` | **Planned (F2 — pending team agreement)** |
| `GET` | `/api/releases` | List recorded versioned release metadata (read-only F5 reference) | None | `{ releases: [{ id, serviceName, version, imageTag, imageDigest, commitId, expectedVersionResponse, isCompatible, isCurrent, notes, recordedAt }] }` | `500` | **Planned (F5 — pending team agreement)** |

### Authentication integration notes

- Frontend requests should use same-origin relative URLs and `credentials: "same-origin"` (or `"include"` when required by the client); do not read or store the HttpOnly cookie in JavaScript.
- The browser supplies the `Origin` header for `POST` requests. Do not proxy authentication requests through a different origin.
- Frontend registration returns a public user but does not create a session; users must sign in after registering.
- The frontend exposes `/login` and `/register` page components, with a successful-login callback for application-level navigation. Protected routes and global authentication state remain outside this integration boundary.
- Authentication remains a scope addition relative to PRD v1.3 F8; issue #4 describes it as mentor-directed, but the PRD still records approval as pending and no separate mentor approval record was located. Formal scope approval remains unverified.
