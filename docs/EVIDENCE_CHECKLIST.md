# ReleaseGuard — Evidence Checklist

> Status legend: **Passed** | **Failed** | **Pending** | **Not verified**  
> Last updated: 2026-12-30 (Live 5-service + F2 monitoring API verification on `main` `918a7ee`)

---

## Phase 1 — F1: Repeatable Deployment, Routing & Readiness

| Criterion | Status | Actual Evidence |
|---|---|---|
| Exact five Compose services (`postgres`, `api`, `demo-service`, `frontend`, `nginx`) | **Passed** | `docker compose config --services` returned exact 5 names; exit code `0`. |
| Dedicated network named `releaseguard-net` | **Passed** | Created and attached to all 5 services (`docker-compose.yml`). |
| PostgreSQL uses named volume `pgdata` | **Passed** | `sw_t3_releaseguard_pgdata` preserved across container stop/start and API recreate. |
| Only `nginx` publishes a loopback host port | **Passed** | `docker compose ps` shows only `nginx` with `127.0.0.1:8080->80/tcp`; others internal only. |
| One command starts full stack (`docker compose up -d --build --wait`) | **Passed** | Rebuilt and brought all 5 services to `healthy` status. |
| Frontend loads via `http://localhost:8080/` | **Passed** | HTTP `200`, HTML contains `ReleaseGuard`. |
| Nginx forwards `/api/` to `api:3000` (prefix preserved) | **Passed** | `/api/health`, `/api/ready`, and `/api/auth/*` routed cleanly via Nginx. |
| `/api/ready` executes real PostgreSQL `SELECT 1` | **Passed** | Returns `200` (`database: "connected"`) when Postgres is up; `503` (`database: "disconnected"`) when stopped. |
| `demo-service` responds internally (`releaseguard-demo:good-v1`) | **Passed** | `api` fetched `/live`, `/health`, and `/version` (`1.0.0`) over `releaseguard-net`. |
| `scripts/healthcheck.sh` passes when healthy & fails when DB down | **Passed** | Git Bash runs returned `baseline_exit=0`, `failure_exit=1`, `recovery_exit=0`; re-verified `exit 0` on 2026-12-24. |
| Controlled DB failure & recovery verified via logs & row count | **Passed** | On 2026-12-24: `users` count before outage = **`3`**. After `docker compose stop postgres`: `/api/health` returned `200`, `/api/ready` returned `503` (`disconnected`), `scripts/healthcheck.sh` exited `1`, API logged `readiness_check_failed` (`connection_failed`, 2ms). After `docker compose start postgres`: `postgres` healthy, `scripts/healthcheck.sh` exited `0`, `users` count after recovery = **`3`**, `sw_t3_releaseguard_pgdata` preserved. |
| No real credentials tracked in Git | **Passed** | `.env` and `secrets/postgres_password.txt` are gitignored; `.env.example` contains placeholders only. |
| Second-person fresh-clone startup rehearsal (≤ 5 min) | **Pending** | Must be performed and timed independently by Eswar (`@eswars86`) or Yashmieen (`@Yashmieen`) on their own machine using the checklist in `docs/runbook.md`. |

---

## Authentication Integration (Mentor-Directed — Issues #4, #5, #6)

| Criterion | Status | Actual Evidence |
|---|---|---|
| Committed Prisma migration deploys automatically on API startup | **Passed** | API startup logs showed `Applying migration 20261223150000_add_authentication` → `All migrations have been successfully applied.` |
| Nginx routes `/login`, `/register`, and sets `Cache-Control: no-store` on `/api/auth/` | **Passed** | `scripts/auth-smoke-test.sh` confirmed HTTP `200` for `/login` & `/register` and `Cache-Control: no-store` on `/api/auth/me`. |
| Full-stack register, duplicate (409), invalid login (401), valid login (200), `/api/auth/me` (200), logout (200), post-logout reject (401) | **Passed** | `scripts/auth-smoke-test.sh` passed all 14 assertions (`exit 0`). |
| Session persists across `api` container replacement | **Passed** | Recreated `api` (`docker compose up -d --force-recreate api --wait`); `/api/auth/me` remained HTTP `200` before logout and `401` after logout. |
| Frontend auth state, protected routes, expired session & logout unit tests | **Passed** | `app/frontend`: `npm test` passed **20/20** tests (3 test files); `npm run lint` & `npm run build` passed. |
| Backend unit & lint/build checks | **Passed** | `app/api`: `npm run lint`, `npm run build` passed; `npm test` passed `5/5` (13 DB tests skipped locally without `AUTH_TEST_DATABASE_URL`; executed in GitHub Actions). |
| GitHub Actions `Verify Application` required status check in `protect-main` ruleset | **Pending (Admin task)** | Ruleset `protect-main` enforces PR + 1 approval, but does not yet list `Verify Application` under `required_status_checks`. |
| Interactive manual browser walkthrough of UI | **Not verified** | Automated HTTP smoke + Vitest/Testing Library tests executed; visual browser click-through pending reviewer check. |

---

## Future / In-Progress Features

| Feature | Status | Notes |
|---|---|---|
| F2 — Monitoring engine, incidents & dashboard | **Merged & Live-API Verified (partial)** | Merged across **PR #27, #29, #34, #35**. Verified live on 2026-12-30 against latest `main` (`918a7ee`): migrations `20261224100000_add_monitoring` & `20261228100000_add_incidents` applied automatically; unauthenticated `GET /api/status` returned `401`; authenticated `GET /api/status` returned `{ data: { summary: { totalServices: 1, healthyServices: 1, unhealthyServices: 0, unknownServices: 0, activeIncidents: 0 }, services: [demo-service Healthy, HTTP 200, 126ms] } }`; `GET /api/services` returned `1` service; `GET /api/services/:id/checks?limit=5` returned `5` real PostgreSQL rows; `GET /api/incidents` returned `{ data: ... }`. `scripts/healthcheck.sh` & `scripts/auth-smoke-test.sh` both exited `0`. **Still pending:** controlled `demo-service` faulty-release test verifying 1 active incident within 35s and automatic recovery closure. |
| F3 — GitHub Actions CI, smoke checks & faulty PR test | **In Progress (Basic CI + auth DB tests)** | Passing today: checkout, Node 22, `npm ci`, disposable Postgres + migrations, backend lint/build/test, frontend lint/test/build, demo-service build, `docker compose config`. **Missing F3 items (Issue #11):** Hadolint step, `docker compose build`, full 5-service Compose startup & bounded readiness wait (≤120s), Nginx smoke tests (`healthcheck.sh` + `auth-smoke-test.sh`), failure log artifact upload (`if: failure()`), container cleanup (`if: always()`), and deliberately faulty PR test. |
| F4 — Persistence replacement test, `backup.sh` & `restore.sh` | **Pending** | Phase 4 (scripts exit `1` as scaffolds) |
| F5 — Versioned faulty release, `rollback.sh` & independent rehearsal | **Pending** | Phase 5 (script exits `1` as scaffold) |
| Trivy image security scan & Hadolint execution | **Not verified** | Not installed/executed in this environment; planned for CI / Phase 6 |
| Real-world pilot testing (29 Dec & 2 Jan) | **Pending** | Tracked in `docs/user-testing.md` |
