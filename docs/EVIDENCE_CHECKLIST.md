# ReleaseGuard — Evidence Checklist

> Status legend: **Passed** | **Failed** | **Pending** | **Not verified**  
<<<<<<< HEAD
> Last updated: 2026-12-30 (monitoring scheduler tests and F4 backup/restore tooling added; live-service and database acceptance still pending)
=======
> Last updated: 2026-12-30 (Live 5-service + F2 monitoring API verification on `main` `918a7ee`)
>>>>>>> 1faa99e9aa6eb0c0e4f37b5c619ca2e505ef7d1f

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
| Backend unit & lint/build checks | **Passed** | On 2026-12-30, `app/api`: `npm run lint`, `npm run build`, and `npm test` passed; Vitest reported **26 passed, 16 skipped** because database integration tests require `AUTH_TEST_DATABASE_URL`. |
| GitHub Actions `Verify Application` required status check in `protect-main` ruleset | **Pending (Admin task)** | Ruleset `protect-main` enforces PR + 1 approval, but does not yet list `Verify Application` under `required_status_checks`. |
| Interactive manual browser walkthrough of UI | **Not verified** | Automated HTTP smoke + Vitest/Testing Library tests executed; visual browser click-through pending reviewer check. |

---

## Phase 2 — F2: Monitoring and Incident Recovery (Issue #9)

| Criterion | Status | Actual Evidence |
|---|---|---|
| 10-second scheduled checks and 2-second request timeout | **Passed** | The scheduled unit test confirms a 2-second timeout and a 10-second cycle using fake timers. Real persisted checks against the faulty demo release were spaced **9.91s** and **10.04s** apart. |
| Three scheduled failures create exactly one active incident within 35 seconds | **Passed** | Full backend suite passed **42/42**, including the scheduled PostgreSQL integration test. The controlled faulty demo release created one active incident with `failureCount=3` in **23.66s**. |
| Healthy recovery resolves the same incident and preserves history | **Passed** | Rebuilt the isolated demo service as healthy; the same incident ID became `RESOLVED`, the service returned to `Healthy` with zero consecutive failures, and the incident row remained in history. |
| Controlled faulty demo-service release and recovery against PostgreSQL | **Passed (isolated test project)** | Used a dedicated Compose project, named volume, network, and image tags. The primary Compose project's database/volume was not used. |
| Incident/check persistence after API container replacement | **Passed (isolated test project)** | Recreated the API container. All **59** pre-replacement health-check IDs and row values remained; the count became **60** after the new API's startup check. The **2** incident rows and their values were unchanged. |
| Issue #9 acceptance status | **Acceptance verified locally** | The acceptance criteria were exercised against a disposable PostgreSQL database and controlled faulty/healthy demo releases. GitHub issue state was not changed. |

## Phase 4 — F4: Logical Backup and Isolated Restore

| Criterion | Status | Actual Evidence |
|---|---|---|
| Timestamped logical backup and checksum | **Passed (disposable PostgreSQL)** | Created a real custom-format PostgreSQL dump and SHA-256 sidecar from the isolated test database; checksum was validated during restore. The mocked test additionally checks filename, tamper, and refusal paths. |
| Isolated restore, baseline comparison, and overwrite/tamper safety | **Passed (disposable PostgreSQL)** | Restored to new `releaseguard_restore_…` and `releaseguard_baseline_…` databases. All **7** public tables matched by row count, record-ID digest, and full-row value digest. Mocked tests also verified mismatch, existing-target, and checksum-tamper rejection. |
| API-container replacement preserves monitoring and incident records | **Passed (disposable PostgreSQL)** | The API container ID changed; existing health-check IDs/values and both incident rows/values remained unchanged. |
| Issue #12 acceptance status | **Acceptance verified locally** | Isolated backup/restore comparison and API replacement rehearsal passed. GitHub issue state was not changed. |

## Future / In-Progress Features

| Feature | Status | Notes |
|---|---|---|
<<<<<<< HEAD
| F2 — Monitoring engine, incidents & dashboard | **Acceptance verified locally** | Timer/timeout tests, PostgreSQL integration tests, controlled faulty release detection, recovery, and API-replacement persistence passed in the isolated verification project. GitHub issue state was not changed. |
=======
| F2 — Monitoring engine, incidents & dashboard | **Merged & Live-API Verified (partial)** | Merged across **PR #27, #29, #34, #35**. Verified live on 2026-12-30 against latest `main` (`918a7ee`): migrations `20261224100000_add_monitoring` & `20261228100000_add_incidents` applied automatically; unauthenticated `GET /api/status` returned `401`; authenticated `GET /api/status` returned `{ data: { summary: { totalServices: 1, healthyServices: 1, unhealthyServices: 0, unknownServices: 0, activeIncidents: 0 }, services: [demo-service Healthy, HTTP 200, 126ms] } }`; `GET /api/services` returned `1` service; `GET /api/services/:id/checks?limit=5` returned `5` real PostgreSQL rows; `GET /api/incidents` returned `{ data: ... }`. `scripts/healthcheck.sh` & `scripts/auth-smoke-test.sh` both exited `0`. **Still pending:** controlled `demo-service` faulty-release test verifying 1 active incident within 35s and automatic recovery closure. |
>>>>>>> 1faa99e9aa6eb0c0e4f37b5c619ca2e505ef7d1f
| F3 — GitHub Actions CI, smoke checks & faulty PR test | **In Progress (Basic CI + auth DB tests)** | Passing today: checkout, Node 22, `npm ci`, disposable Postgres + migrations, backend lint/build/test, frontend lint/test/build, demo-service build, `docker compose config`. **Missing F3 items (Issue #11):** Hadolint step, `docker compose build`, full 5-service Compose startup & bounded readiness wait (≤120s), Nginx smoke tests (`healthcheck.sh` + `auth-smoke-test.sh`), failure log artifact upload (`if: failure()`), container cleanup (`if: always()`), and deliberately faulty PR test. |
| F4 — Persistence replacement test, `backup.sh` & `restore.sh` | **Acceptance verified locally** | Live logical backup, checksum, isolated restore comparison, and API-container replacement passed against the disposable verification project. GitHub issue state was not changed. |
| F5 — Versioned faulty release, `rollback.sh` & independent rehearsal | **Pending** | Phase 5 (script exits `1` as scaffold) |
| Trivy image security scan & Hadolint execution | **Not verified** | Not installed/executed in this environment; planned for CI / Phase 6 |
| Real-world pilot testing (29 Dec & 2 Jan) | **Pending** | Tracked in `docs/user-testing.md` |
