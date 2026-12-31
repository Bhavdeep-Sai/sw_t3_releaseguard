# ReleaseGuard — Implementation Plan

> **Project:** ReleaseGuard — *Deploy. Monitor. Recover.*  
> **Team:** DevGuards (Team Lead: Emparala Bhavdeep Sai | Backend: Eswar | Frontend: Yashmieen)  
> **Faculty Mentor:** Anubhav  
> **Authoritative Source:** ReleaseGuard PRD v1.3 (`docs/PRD.md`, 21 December 2026)  
> **Build & Delivery Window:** 21 December 2026 – 3 January 2027 (14 calendar days)  
> **Plan Status (updated 31 Dec 2026):** **F1** (PR #2, #26), mentor-directed **authentication** (PR #23–#25), **F2** monitoring/dashboard/incidents (PR #27, #29, #34, #35), **F3** full-stack CI (PR #39), and **F4** backup/restore tooling (PR #40) are merged to `main`. **F5** release manifest (`docs/releases.json`), `scripts/rollback.sh`, and rollback tests are implemented on `feat/releaseguard-final-completion`. **Pending:** live Playwright E2E + 20-run p95, Trivy image scan, deliberately faulty CI PR test, second-person fresh-clone rehearsal (≤ 5 min), independent rollback rehearsal (< 2 min), and pilot feedback.

---

## Table of Contents

1. [Architecture](#1-architecture)
2. [Repository Structure](#2-repository-structure)
3. [Database Schema](#3-database-schema)
4. [API Contract](#4-api-contract)
5. [Frontend Design](#5-frontend-design)
6. [Feature Dependencies](#6-feature-dependencies)
7. [Implementation Phases](#7-implementation-phases)
8. [Testing Strategy](#8-testing-strategy)
9. [Team Responsibilities](#9-team-responsibilities)
10. [Acceptance Criteria](#10-acceptance-criteria)

---

## 1. Architecture

ReleaseGuard is a self-hosted, five-service Docker Compose application running on a single isolated bridge network (`releaseguard-net`). Only `nginx` publishes a host port, bound strictly to the loopback interface (`127.0.0.1:8080:80`). All other services communicate internally using Docker Compose service names.

### 1.1 System Diagram

```mermaid
flowchart TD
    Browser["Browser / Operator\nhttp://127.0.0.1:8080"] --> Nginx["nginx:80\n(Port 127.0.0.1:8080:80)"]

    subgraph Net["Docker Network: releaseguard-net"]
        Nginx -->|"/ (SPA + static assets)"| Frontend["frontend:80\n(React + Vite static build)"]
        Nginx -->|"/api/ (prefix preserved)"| API["api:3000\n(Express + TypeScript + Monitor)"]

        API -->|"Prisma SQL\n(postgres:5432)"| Postgres["postgres:5432\n(PostgreSQL)"]
        Postgres --> Volume[("Named Volume:\npgdata")]

        API -->|"HTTP GET every 10s\n(2s timeout, no redirects)"| Demo["demo-service:8080\n(/health & /version)"]
    end

    API -.->|"Optional HTTP GET\n(allowlisted, max 3 total)"| External["Approved External\nHTTP Endpoints"]
```

### 1.2 Service Definitions

| Service | Image / Build | Internal Port | Host Port | Responsibility | Healthcheck / Readiness |
|---|---|---|---|---|---|
| `nginx` | Custom Nginx config (`./nginx`) | `80` | `127.0.0.1:8080:80` | Single entry point & reverse proxy. Routes `/` to `frontend:80` and `/api/` to `api:3000` (preserving `/api/` prefix). | `wget` / `curl` check against Nginx health endpoint or `/` |
| `frontend` | Multi-stage build (`./app/frontend/Dockerfile`) | `80` | None | Serves compiled React + TypeScript + Vite + Tailwind CSS production bundle via lightweight static web server (Nginx Alpine). | HTTP 200 on `http://127.0.0.1:80/` |
| `api` | Multi-stage build (`./app/Dockerfile`, context `./app`) | `3000` | None | Express REST API, `/api/ready` DB readiness probe, in-process scheduled HTTP monitoring worker, failure counter & incident state machine, Prisma ORM client. | HTTP 200 on `http://127.0.0.1:3000/api/ready` |
| `postgres` | Official `postgres:16-alpine` (pinned digest/tag) | `5432` | None | Persistent relational store for services, health checks, incidents, and release records. Data stored on named volume `pgdata`. | `pg_isready -U $POSTGRES_USER -d $POSTGRES_DB` |
| `demo-service` | Multi-stage build (`./app/demo-service/Dockerfile`) | `8080` | None | Controlled demo app exposing `/health` and `/version`. Supports healthy and compatible faulty release modes/tags for F2 & F5 testing. | Internal `/health` is intentionally polled by `api` (Compose `healthcheck` optional or bounded so faulty release testing can start cleanly). |

### 1.3 Network, Routing, and Security Boundaries

- **Network:** Dedicated Compose bridge network named `releaseguard-net`.
- **Host exposure:** Only `nginx` publishes a port (`127.0.0.1:8080:80`). `frontend`, `api`, `postgres`, and `demo-service` publish **zero** host ports.
- **Nginx routing:**
  - `location /` → `proxy_pass http://frontend:80;` (with SPA fallback handled inside `frontend` static server).
  - `location /api/` → `proxy_pass http://api:3000;` (**preserves** the `/api/` prefix).
  - Forward standard proxy headers (`Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto`).
- **Database connectivity:** `api` connects to `postgres:5432` using `DATABASE_URL` injected from `.env` (never committed; `.env.example` provides dummy values).
- **Monitoring worker (in-process inside `api`):**
  - Runs every **10 seconds**.
  - Request timeout: **2 seconds** (`AbortController`).
  - Maximum concurrency: **3** simultaneous checks.
  - Maximum configured endpoints: **3** approved HTTP endpoints (MVP limit).
  - **SSRF protection:**
    - Explicit allowlist configured via environment variable (`MONITOR_ALLOWLIST`), e.g. `http://demo-service:8080/health`.
    - Only `http://` and `https://` schemes allowed.
    - Redirects **rejected** (`redirect: "error"` / manual redirect rejection).
    - Exact origin + path matching against allowlist entries before every check.
- **Manual rollback boundary:** The `api` service does **not** mount `/var/run/docker.sock` and cannot control Docker. Rollback is executed by the operator using the documented Compose runbook.
- **Startup order:** `postgres` (`service_healthy`) → `api` (`prisma migrate deploy`, idempotent seed, then HTTP server + monitor) → `frontend` & `demo-service` → `nginx`.
- **No host Node/PostgreSQL required:** Everything builds and runs inside containers with `docker compose up -d --build --wait`.

### 1.4 Demo Service Release Strategy (F5)

To demonstrate safe versioned releases and manual rollback without touching ReleaseGuard's own database schema:
- `demo-service` reads `APP_VERSION` and `DEMO_MODE` (`healthy` or `faulty`) from environment variables (or separate tagged images built from the same Dockerfile with different `BUILD_ARG`/env).
- `GET /version` returns JSON `{ "service": "demo-service", "version": "1.0.0", "status": "ok" }`.
- `GET /health`:
  - In `healthy` release (e.g., `v1.0.0`, known-good tag): returns HTTP `200` with `{ "status": "healthy", "version": "1.0.0" }`.
  - In `faulty` release (e.g., `v1.1.0-faulty`, compatible faulty tag): returns HTTP `503` with `{ "status": "unhealthy", "version": "1.1.0-faulty", "error": "Simulated downstream failure" }`.
- Operators switch versions cleanly by updating `DEMO_IMAGE_TAG` / `DEMO_MODE` (or overriding via `docker-compose.yml` env) and running `docker compose up -d demo-service`.

---

## 2. Repository Structure

```text
sw_t3_releaseguard/
├── .github/
│   ├── workflows/
│   │   └── ci.yml                    # F3: Lint, test, build, Compose smoke tests, failure logs, cleanup
│   └── pull_request_template.md      # PR checklist and review template
├── app/
│   ├── Dockerfile                    # Main backend API Dockerfile (planned build context: app/)
│   ├── .dockerignore                 # Build context exclusions for app/
│   ├── frontend/
│   │   ├── Dockerfile                # Multi-stage Vite build -> Nginx Alpine static server
│   │   ├── nginx.conf                # Internal SPA server on port 80 (planned)
│   │   ├── package.json              # Planned
│   │   ├── package-lock.json         # Planned
│   │   ├── tsconfig.json             # Planned
│   │   ├── vite.config.ts            # Planned
│   │   ├── tailwind.config.ts        # Planned
│   │   ├── index.html                # Planned
│   │   └── src/                      # React + TypeScript dashboard source (planned)
│   ├── api/
│   │   ├── prisma/
│   │   │   ├── migrations/           # Committed SQL migrations (planned)
│   │   │   ├── schema.prisma         # Database models & indexes (planned)
│   │   │   └── seed.ts               # Idempotent seed for demo-service & release record (planned)
│   │   ├── src/                      # Express API, routes, monitor & incident engine (planned)
│   │   ├── package.json              # Planned
│   │   ├── package-lock.json         # Planned
│   │   └── tsconfig.json             # Planned
│   └── demo-service/
│       ├── Dockerfile                # Multi-stage lightweight demo-service image
│       ├── package.json              # Planned
│       ├── package-lock.json         # Planned
│       └── src/                      # Exposes GET /health and GET /version (planned)
├── docs/
│   ├── feedback/
│   │   └── .gitkeep                  # Genuine user testimonials & consented feedback
│   ├── images/
│   │   └── architecture.png          # System architecture diagram (PRD v1.3)
│   ├── decisions.md                  # Architecture & technical decision log (incl. docker-compose.yml)
│   ├── PRD.md                        # Exact copy of ReleaseGuard PRD v1.3
│   ├── DevGuards_ReleaseGuard_PRD_v1.3.md  # Original PRD file (preserved)
│   ├── PROBLEM_STATEMENT.md          # Problem statement extracted from PRD v1.3
│   ├── IMPLEMENTATION_PLAN.md        # This document
│   ├── runbook.md                    # Startup, troubleshooting, backup/restore & rollback guide
│   └── user-testing.md               # Pilot testing & feedback template
├── nginx/
│   └── nginx.conf                    # Reverse proxy: / -> frontend:80 and /api/ -> api:3000
├── scripts/
│   ├── healthcheck.sh                # F1/F3: HTTP smoke & readiness check via Nginx
│   ├── rollback.sh                   # F5: Operator-assisted rollback helper
│   ├── backup.sh                     # F4: Logical PostgreSQL backup (pg_dump)
│   └── restore.sh                    # F4: Isolated test DB restore & baseline comparison
├── tests/
│   ├── unit/                         # Vitest unit tests (allowlist, incident engine, UI components)
│   ├── integration/                  # Vitest + Supertest API integration tests
│   └── e2e/                          # Playwright browser E2E & performance tests
├── .env.example                      # Documented dummy configuration template (no real secrets)
├── .gitignore
├── .hadolint.yaml                    # Dockerfile lint configuration
├── docker-compose.yml                # Single root Compose file (5 services, releaseguard-net, pgdata)
└── README.md                         # Project overview, team, stack, roadmap & setup docs
```

> **Compose filename note:** Per university repository structure requirements, `docker-compose.yml` is used as the single root Compose file (recorded in `docs/decisions.md` as D-10). No duplicate `compose.yaml` is created.

---

## 3. Database Schema

PostgreSQL stores all monitoring state via **Prisma ORM**. No monitoring history is mocked or kept only in memory.

### 3.1 Entity-Relationship Diagram

```mermaid
erDiagram
    MonitoredService ||--o{ HealthCheck : "has checks"
    MonitoredService ||--o{ Incident : "has incidents"

    MonitoredService {
        uuid id PK
        string name
        string url UK
        boolean isEnabled
        string currentStatus "Healthy | Unhealthy | Unknown"
        int consecutiveFailures
        datetime lastCheckedAt
        int lastLatencyMs
        string lastError
        datetime createdAt
        datetime updatedAt
    }

    HealthCheck {
        uuid id PK
        uuid serviceId FK
        datetime checkedAt
        string status "Healthy | Unhealthy"
        int httpStatus
        int latencyMs
        string errorMessage
    }

    Incident {
        uuid id PK
        uuid serviceId FK
        string status "ACTIVE | RESOLVED"
        datetime openedAt
        datetime closedAt
        int failureCount
        string triggerError
        string resolvedNote
    }

    ReleaseRecord {
        uuid id PK
        string serviceName
        string version
        string imageTag
        string imageDigest
        string commitId
        string expectedVersionResponse
        boolean isCompatible
        boolean isCurrent
        string notes
        datetime recordedAt
    }
```

### 3.2 Schema Notes & Constraints

1. **`MonitoredService`**:
   - Represents up to 3 allowlisted HTTP endpoints configured by the operator.
   - `url` is unique and validated against `MONITOR_ALLOWLIST`.
   - `currentStatus` starts as `Unknown` until the first check completes, then transitions to `Healthy` or `Unhealthy`.
   - Stores denormalized latest snapshot (`lastCheckedAt`, `lastLatencyMs`, `lastError`, `consecutiveFailures`) for fast dashboard reads.
2. **`HealthCheck`**:
   - Append-only log of every check executed by the scheduler.
   - Composite index: `@@index([serviceId, checkedAt(sort: Desc)])` to keep queries fast with 1,000+ stored checks.
   - Stores `httpStatus` (nullable on timeout/network/redirect error), `latencyMs` (nullable on failure), and `errorMessage` (sanitized summary).
3. **`Incident`**:
   - Created inside a **Prisma transaction** when `consecutiveFailures` reaches `3` and **no active incident exists** for that `serviceId`.
   - Partial unique index (added in SQL migration):
     ```sql
     CREATE UNIQUE INDEX IF NOT EXISTS "incident_one_active_per_service"
     ON "Incident" ("serviceId")
     WHERE "status" = 'ACTIVE';
     ```
     This guarantees at the database level that repeated failures can **never** create duplicate active incidents.
   - When a subsequent check succeeds, the transaction resets `consecutiveFailures = 0`, sets `currentStatus = 'Healthy'`, and closes any `ACTIVE` incident (`status = 'RESOLVED'`, `closedAt = now`).
4. **`ReleaseRecord`**:
   - Records versioned releases for `demo-service` (image tag/digest, commit ID, expected `/version` response, database compatibility flag).
   - Supports F5 rollback verification and operator reference on the dashboard.
5. **Persistence & Non-Destructive Startup**:
   - Database files live exclusively in Docker named volume `pgdata`.
   - Container startup runs `prisma migrate deploy` (never `migrate reset` or `db push --force-reset`).
   - Seeding uses idempotent `upsert` keyed on `url` (for `MonitoredService`) and `(serviceName, version)` (for `ReleaseRecord`), so replacing the `api` container preserves all existing records without overwriting historical checks or incidents.

---

## 4. API Contract

All endpoints are served by `api:3000` and accessed externally through Nginx at `http://127.0.0.1:8080/api/...` with the `/api/` prefix preserved.

> **Read-only MVP:** No endpoint mutates Docker containers or triggers automated rollback. Service configuration is operator-managed via environment allowlist.

### 4.1 Endpoint Summary

| Method | Path | Purpose | Success Status | Error Statuses |
|---|---|---|---|---|
| `GET` | `/api/health` | Process liveness probe (Express is running) | `200 OK` | — |
| `GET` | `/api/ready` | Readiness probe — returns `200` **only** when PostgreSQL responds to `SELECT 1` | `200 OK` | `503 Service Unavailable` |
| `GET` | `/api/status` | Full dashboard payload: summary counts, all monitored services, active incidents, recently resolved incidents | `200 OK` | `500`, `503` |
| `GET` | `/api/services` | List configured allowlisted services (max 3) | `200 OK` | `500` |
| `GET` | `/api/services/:id/checks` | Recent health checks for a service (query: `?limit=50`, max `200`) | `200 OK` | `400`, `404`, `500` |
| `GET` | `/api/incidents` | List incidents (query: `?status=ACTIVE|RESOLVED`) | `200 OK` | `400`, `500` |
| `GET` | `/api/releases` | List recorded release records (for F5 rollback reference) | `200 OK` | `500` |

### 4.2 Representative Payloads

#### `GET /api/ready`
- **200 OK** (PostgreSQL reachable):
```json
{
  "status": "ready",
  "database": "connected",
  "timestamp": "2026-12-24T10:00:00.000Z"
}
```
- **503 Service Unavailable** (PostgreSQL unreachable):
```json
{
  "status": "not_ready",
  "database": "disconnected",
  "error": "Database connectivity check failed",
  "timestamp": "2026-12-24T10:00:00.000Z"
}
```

#### `GET /api/status`
```json
{
  "generatedAt": "2026-12-24T10:00:10.000Z",
  "pollIntervalSeconds": 10,
  "timeoutMs": 2000,
  "summary": {
    "totalServices": 1,
    "healthy": 1,
    "unhealthy": 0,
    "unknown": 0,
    "activeIncidents": 0
  },
  "services": [
    {
      "id": "b6d9f1a0-...",
      "name": "Demo Service",
      "url": "http://demo-service:8080/health",
      "currentStatus": "Healthy",
      "consecutiveFailures": 0,
      "lastCheckedAt": "2026-12-24T10:00:08.120Z",
      "lastHttpStatus": 200,
      "lastLatencyMs": 14,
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

#### `GET /api/releases`
```json
{
  "releases": [
    {
      "id": "c3a2...",
      "serviceName": "demo-service",
      "version": "1.0.0",
      "imageTag": "releaseguard/demo-service:1.0.0",
      "imageDigest": "sha256:...",
      "commitId": "<actual-git-sha>",
      "expectedVersionResponse": "1.0.0",
      "isCompatible": true,
      "isCurrent": true,
      "notes": "Known-good baseline release",
      "recordedAt": "2026-12-29T09:00:00.000Z"
    }
  ]
}
```

#### Standard Error Response Format
```json
{
  "error": {
    "code": "SERVICE_NOT_FOUND",
    "message": "No monitored service found with the provided ID."
  }
}
```

---

## 5. Frontend Design

The MVP frontend is a **single read-only dashboard** built with React, TypeScript, Vite, and Tailwind CSS. It optimizes for clarity so pilot users can distinguish Healthy vs. Unhealthy services in under **60 seconds**.

### 5.1 Layout & Components

```text
+-----------------------------------------------------------------------+
| ReleaseGuard   Deploy. Monitor. Recover.     [Live • Last sync: 2s]   |
+-----------------------------------------------------------------------+
| [ Total: 1 ]  [ Healthy: 1 ]  [ Unhealthy: 0 ]  [ Active Incidents: 0]|
+-----------------------------------------------------------------------+
| Monitored Services                                                    |
| +-------------------------------------------------------------------+ |
| | Demo Service                            [ ● Healthy ]             | |
| | Endpoint: http://demo-service:8080/health                         | |
| | Last check: 10:00:08 (2s ago)   Latency: 14 ms   HTTP: 200        | |
| | Error: None                                      Failures: 0 / 3  | |
| +-------------------------------------------------------------------+ |
+-----------------------------------------------------------------------+
| Active Incidents (0)                                                  |
| No active incidents. All monitored services are operating normally.   |
|                                                                       |
| Recently Resolved Incidents                                           |
| (Table/list with service, openedAt, closedAt, duration, triggerError) |
+-----------------------------------------------------------------------+
| Known-Good Release Reference (demo-service)                           |
| Version: 1.0.0 | Tag: releaseguard/demo-service:1.0.0 | Compatible    |
| Recovery is operator-controlled via docs/runbook.md                     |
+-----------------------------------------------------------------------+
```

### 5.2 Visual & UX Design Decisions

- **Accessible status signaling:** Every status combines **color + icon + text label**:
  - `Healthy` — emerald green badge + check icon
  - `Unhealthy` — red badge + alert icon
  - `Unknown` — slate/amber badge + question/clock icon
- **Auto-refresh:** Polls `GET /api/status` and `GET /api/releases` every 5 seconds while visible, with a manual "Refresh" button and visible last-updated timestamp.
- **Resilient UI states:**
  - Initial loading skeleton (no layout jump).
  - Clear API unreachable banner (e.g., if `api` or `postgres` is down) showing the exact failure state without crashing or displaying stale fake data.
  - Clear empty state if zero services are configured.
- **Performance:** Lightweight bundle, no heavy charting libraries in MVP, memoized cards. Easily meets the **p95 ≤ 2 seconds** target across 20 warm local browser runs with 3 services and 1,000 stored checks.
- **Responsive layout:** Clean grid on desktop laptops (primary testing target) and single-column stack on narrower viewports.

---

## 6. Feature Dependencies

```mermaid
flowchart LR
    F0["Phase 0\nRepo, Contracts\n& Config"] --> F1["F1\nDocker Compose,\nNginx & Readiness"]
    F0 --> F2B["F2 Backend\nMonitor, DB &\nIncident Logic"]
    F0 --> F2F["F2 Frontend\nRead-Only\nDashboard"]

    F1 --> F2I["F2 Integration\nEnd-to-End Monitoring\n& Recovery"]
    F2B --> F2I
    F2F --> F2I

    F1 --> F3["F3\nGitHub Actions CI\n& Smoke Tests"]
    F2I --> F3

    F2B --> F4["F4\nPersistence, Backup\n& Isolated Restore"]
    F1 --> F4

    F2I --> F5["F5\nVersioned Releases &\nManual Rollback"]
    F4 --> F5

    F3 --> Final["Security Scan,\nNFRs, Pilot &\nFinal Evidence"]
    F5 --> Final
```

- **Critical path:** `F0 → F1 → F2 Integration → F5 → Final Delivery`.
- **Parallelism:** While Bhavdeep builds F1 (`docker-compose.yml`, Dockerfiles, `nginx/nginx.conf`, `app/demo-service/`), Eswar builds Prisma schema + Express API + monitor in `app/api/`, and Yashmieen builds the React dashboard in `app/frontend/` against the finalized Section 4 API contract.
- **Deferred scope (not on critical path):**
  - *Should-have (only after F1–F5 pass all acceptance criteria):* F6 (release history page & incident filtering), F7 (in-app notifications & basic uptime trends).
  - *Out of scope:* F8 (auth, multi-team, external notifications), F9 (Prometheus/Grafana, cloud hosting, AI diagnosis, automated rollback).

---

## 7. Implementation Phases

Aligned directly with the PRD v1.3 14-day build schedule (21 Dec 2026 – 3 Jan 2027).

| Phase | Target Dates | Primary Owner(s) | Scope & Deliverables | Exit Gate |
|---|---|---|---|---|
| **Phase 0: Foundation & Contracts** | 21 Dec | All | Repo structure, `.gitignore`, `.env.example`, this implementation plan, finalized API contract & schema design. Begin pilot outreach. | Plan committed & reviewed by team. |
| **Phase 1: F1 — Stack, Routing & Readiness** | 22–24 Dec | Bhavdeep (lead), Eswar, Yashmieen | Dockerfiles (`app/Dockerfile`, `app/frontend/Dockerfile`, `app/demo-service/Dockerfile`); `docker-compose.yml` with exact 5 services, `releaseguard-net`, `pgdata`; `nginx/nginx.conf` (`/` and `/api/`); `scripts/healthcheck.sh`; troubleshooting section in `docs/runbook.md`. | `docker compose up -d --build --wait` starts all 5 services in <5 min; only `nginx` binds `127.0.0.1:8080:80`; `/api/ready` returns 200 only when Postgres is up; fault diagnosis verified via logs. |
| **Phase 2: F2 — Monitoring & Dashboard** | 22–25 Dec | Eswar (backend), Yashmieen (frontend) | Prisma schema + migration (`app/api/prisma/`) + idempotent seed; allowlist & redirect rejection; 10s/2s-timeout monitor worker; transactional 3-failure incident engine; all `/api/*` routes (`app/api/src/`); single read-only React dashboard (`app/frontend/src/`) connected to real API. | Controlled `demo-service` failure creates **1** active incident within **35s**; repeated failures do not duplicate; recovery closes incident automatically; dashboard shows real DB-backed status. |
| **Phase 3: F3 — CI & Automated Smoke Tests** | 26–27 Dec | Bhavdeep (lead), Eswar, Yashmieen | `.github/workflows/ci.yml` (lint, typecheck, Vitest/Supertest, Hadolint, Docker builds, Compose startup, bounded readiness wait ≤120s, `scripts/healthcheck.sh`, log artifact preservation on failure, `always()` teardown). | Passing PR succeeds end-to-end; deliberately faulty PR fails smoke test with retained logs and clean container teardown. |
| **Phase 4: F4 — Persistence, Backup & Restore** | 28 Dec | Eswar (lead), Bhavdeep | API container replacement persistence check, `scripts/backup.sh` (`pg_dump`), `scripts/restore.sh` (isolated test DB restore & row/ID/value diff). | Existing monitoring records survive `api` container replacement without re-seeding; restored isolated DB matches baseline counts, IDs, and values; original `pgdata` untouched. |
| **Phase 5: Pilot 1 & F5 — Releases & Rollback** | 29–30 Dec | Yashmieen (pilot), Bhavdeep & Eswar (F5) | First real-user pilot (2–3 student devs, logged in `docs/user-testing.md`). Versioned healthy (`v1.0.0`) and faulty (`v1.1.0-faulty`) `demo-service` releases; `ReleaseRecord` entries; `docs/runbook.md` rollback steps + `scripts/rollback.sh`; independent timed rollback rehearsal. | Second operator restores known-good release in **<2 min**; `/version` & `/health` verified; incident closed; DB records intact; pilot 1 observations recorded. |
| **Phase 6: Security, NFRs, Pilot 2 & Delivery** | 31 Dec – 3 Jan | All | Trivy image scan & remediation/review notes; Playwright E2E (`tests/e2e/`) + 20 warm-run dashboard p95 measurement; essential feedback fixes; follow-up pilot (2 Jan); finalized `README.md`, `docs/user-testing.md` & `docs/feedback/`. | All F1–F5 & NFR evidence verified and documented by 3 Jan 2027. |

---

## 8. Testing Strategy

Every test layer uses real code and real containers where applicable. **No test results, CI links, or user feedback will ever be fabricated.**

| Layer | Tools | What It Verifies |
|---|---|---|
| **Static Analysis & Linting** | ESLint, `tsc --noEmit`, Hadolint | Code quality, strict TypeScript types, Dockerfile best practices (pinned base images, non-root users, layer hygiene). |
| **Unit Tests** | Vitest | URL allowlist enforcement (reject unapproved hosts/schemes/ports), redirect rejection, 2s timeout handling, failure counting (`0→1→2→3` opens 1 incident), duplicate prevention, recovery reset & close. |
| **API Integration Tests** | Vitest + Supertest | `/api/health`, `/api/ready` (returns 200 when DB healthy, 503 when DB fails), `/api/status`, `/api/services`, `/api/services/:id/checks`, `/api/incidents`, `/api/releases`, invalid ID 400/404 handling. |
| **Frontend Component Tests** | Vitest + Testing Library | `ServiceCard` renders `Healthy`/`Unhealthy`/`Unknown` accurately, `IncidentsPanel` shows active vs resolved incidents, API error banner renders on failed fetch. |
| **Full-Stack Smoke Tests** | `scripts/healthcheck.sh` (`curl`) | Run via `http://127.0.0.1:8080`: root `/` returns HTTP 200 HTML, `/api/ready` returns HTTP 200 JSON, `/api/status` returns HTTP 200 JSON with expected schema. Also verifies `docker compose config --services` lists the exact 5 services and only `nginx` publishes a host port. |
| **Browser E2E & Performance** | Playwright (`tests/e2e/`) | Loads dashboard through Nginx, verifies real backend status & incident display, verifies recovery state transition, and measures p95 render time over **20 warm local runs** (target ≤ 2s with up to 3 services and 1,000 checks). |
| **Security & Image Scanning** | Trivy, config audit | Scans built container images for high/critical vulnerabilities; documents findings and remediations. Checks repo for zero hardcoded credentials or tracked `.env` files. |
| **Operational Rehearsals** | Shell scripts + timed manual runs | F4 API container replacement persistence check, `scripts/backup.sh` (`pg_dump`) + `scripts/restore.sh` isolated test DB restore comparison, F5 independent rollback rehearsal (< 2 min). |

---

## 9. Team Responsibilities

### 9.1 Role Matrix (Final Team Responsibilities)

| Member | GitHub | Role | Responsibilities |
|---|---|---|---|
| **Bhavdeep Sai** | `@Bhavdeep-Sai` | Team Lead — System Architecture & DevOps Engineer | System architecture; Docker, Docker Compose and Nginx; GitHub Actions CI; security scanning; release versioning and rollback; full-stack integration; repository management; final deployment and technical verification |
| **Eswar** | `@eswars86` | Backend & Reliability Engineer | Express and TypeScript backend; PostgreSQL and Prisma; database migrations; authentication endpoints (if mentor-approved); application monitoring engine; incident detection and recovery; backend API integration and testing; database backup and restoration |
| **Yashmieen** | `@Yashmieen` | Frontend & Product Engineer | React, TypeScript and Tailwind frontend; authentication pages (if mentor-approved); monitoring dashboard; incident and recovery interface; frontend and backend integration; responsive design; browser and usability testing; real-world user testing and feedback |
| **Anubhav** | — | Faculty Mentor | PRD review, scope guidance, milestone evaluation |

> **Scope clarification on authentication:** PRD v1.3 (`docs/PRD.md`) records user authentication as **future scope (F8)**. Issue #4 requests implementation as mentor-directed, and the backend APIs are being delivered under that issue; however, no separate mentor approval record was found in the repository or issue comments. Formal approval remains unverified, so this change does not revise the PRD or claim authentication is an approved MVP requirement.
>
> **PRD approval note:** `docs/PRD.md` retains its recorded status (*Returned — Revised for resubmission; approval pending*) until formal approval is confirmed.

### 9.2 Collaboration & Git Workflow

See [CONTRIBUTING.md](../CONTRIBUTING.md) for the mandatory 14-step workflow, allowed task types (`feat`, `chore`, `test`, `fix`, `docs`), naming conventions, PR template rules, and repository safety rules.

- Never push directly to `main`, never force-push `main`, and never self-merge pull requests.
- Never delete an existing PostgreSQL volume (`pgdata`) during troubleshooting.

---

## 10. Acceptance Criteria

### 10.1 Mandatory Feature Acceptance Checklists

#### F1 — Repeatable Deployment, Routing & Diagnostics
- [ ] One command (`docker compose up -d --build --wait`) starts all 5 exact services: `nginx`, `frontend`, `api`, `postgres`, `demo-service`.
- [ ] `docker compose config --services` matches those exact 5 names.
- [ ] Dedicated network is named `releaseguard-net`.
- [ ] Only `nginx` publishes a host port (`127.0.0.1:8080:80`).
- [ ] `/` routes to `frontend:80` and `/api/` routes to `api:3000` (prefix preserved).
- [ ] `/api/ready` returns HTTP `200` only when PostgreSQL is reachable (`503` otherwise).
- [ ] A second team member starts the complete stack from a fresh clone within **5 minutes**.
- [ ] A prepared service fault is diagnosed and resolved using `nginx`, `api`, and `postgres` logs.

#### F2 — Health Monitoring, Dashboard & Incidents
- [ ] Operator can configure up to **3** approved HTTP endpoints via explicit allowlist.
- [ ] Unapproved destinations and HTTP redirects are rejected.
- [ ] Checks execute every **10 seconds** with a **2-second** timeout (max 3 concurrent).
- [ ] PostgreSQL persists check time, HTTP status, response time or error message.
- [ ] Dashboard displays app name, health status (`Healthy` / `Unhealthy` / `Unknown`), latest check time, and latency or error from live backend data.
- [ ] **3 consecutive failed checks** create exactly **1 active incident** within **35 seconds** in controlled testing.
- [ ] Repeated failures do **not** create duplicate active incidents (enforced by transaction + DB partial unique index).
- [ ] A successful recovery check closes the active incident and records `closedAt`.

#### F3 — Automated CI Verification
- [ ] GitHub Actions runs linting, automated tests, and Docker image builds.
- [ ] CI starts the full 5-service Compose stack and verifies service readiness within 120s after image build.
- [ ] Smoke test through Nginx verifies dashboard HTML, `/api/ready` (200), and `/api/status` (200).
- [ ] A valid PR passes all checks.
- [ ] A deliberately faulty PR fails the smoke test and preserves diagnostic container logs as artifacts.
- [ ] Disposable CI containers are cleaned up after every run, including failures.

#### F4 — Persistence, Backup & Isolated Restoration
- [ ] PostgreSQL stores data on named volume `pgdata`.
- [ ] Baseline record IDs and values are captured before replacing the `api` container.
- [ ] Same records remain intact after replacing the `api` container without re-seeding.
- [ ] Logical backup (`pg_dump`) is generated successfully.
- [ ] Backup restores cleanly into a **separate isolated test database**.
- [ ] Restored record counts, IDs, and values match the baseline exactly.
- [ ] Original `pgdata` volume is preserved throughout.

#### F5 — Versioned Releases & Manual Rollback
- [ ] Release record documents known-good image tag/digest, commit ID, expected `/version` response, and compatibility note.
- [ ] Faulty `demo-service` release is deployed and detected by ReleaseGuard.
- [ ] An independent team member executes `docs/runbook.md`.
- [ ] Known-good release is restored within **2 minutes**.
- [ ] Restored `/version` returns the expected version and `/health` returns HTTP `200`.
- [ ] ReleaseGuard detects recovery and closes the active incident.
- [ ] Existing monitoring records remain intact (if DB compatibility is uncertain, operator stops rather than resetting Postgres).

### 10.2 Non-Functional Requirements (PRD Section 7)

| Area | Target | Verification Method |
|---|---|---|
| Reliability | Startup ≤ 5 min; HTTP check timeout = 2s; CI readiness + smoke ≤ 120s post-build | Timed fresh-clone startup, unit test, CI run timing |
| Performance | Dashboard p95 render ≤ 2s over 20 warm local runs (3 services, 1,000 checks) | Playwright script in `tests/e2e/` |
| Monitoring | Poll every 10s; incident created ≤ 35s after persistent failure | Controlled `demo-service` fault timing test |
| Security | Zero real secrets tracked; allowlist + redirect rejection; loopback-only `nginx` port | Code audit, unit tests, `docker compose config` |
| Image Security | Trivy scan completed; high-risk actionable findings reviewed/remediated | Trivy scan report documented |
| Data Protection | Records survive container replace & rollback; isolated restore verified | F4 scripts & comparison log |
| Usability | ≥ 2 pilot users identify healthy & unhealthy app in ≤ 60s each | Supervised pilot testing (29 Dec & 2 Jan) |
| Maintainability | All lint, tests & smoke checks pass; clear README, runbook & troubleshooting docs | CI green + doc review |

### 10.3 Evidence Tracking Legend

When implementation begins, track every item honestly in `docs/EVIDENCE_CHECKLIST.md` using these exact states:
- **Planned** — Not yet started.
- **In Progress** — Code or documentation currently being authored.
- **Completed** — Implemented, pending verification in this environment.
- **Tested** — Executed and verified with actual command/test output saved.
- **Unverified** — Cannot be executed in the current environment (e.g., requires live GitHub Actions PR or second physical machine); explicitly noted for the team.
