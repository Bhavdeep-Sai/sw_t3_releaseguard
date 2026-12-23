# ReleaseGuard — API Contract

> **Purpose:** Single coordination reference between Backend (`@eswars86`) and Frontend (`@Yashmieen`).  
> **Routing:** Externally accessible endpoints are served via Nginx at `http://localhost:8080/api/...` with the `/api/` prefix preserved and forwarded to `api:3000`.  
> **Status:** Based strictly on actual source code as of `main` (`b59c620`).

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

### Authentication Endpoints (Conditional / Future Scope)

Authentication is classified as **future scope (F8)** in PRD v1.3. Open GitHub issues #4, #5, and #6 track auth work, so exact auth endpoints (e.g., registration, login, session/token verification) are **pending formal mentor scope confirmation and team agreement** before any contract is frozen.
