# ReleaseGuard — Evidence Checklist

> Status legend: **Passed** | **Failed** | **Pending** | **Not verified**  
> Last updated: 2026-12-30 (monitoring scheduler tests and F4 backup/restore tooling added; live-service and database acceptance still pending)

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
| 10-second scheduled checks and 2-second request timeout | **Passed (automated unit test)** | `app/api/src/__tests__/monitoring.test.ts` exercises `MonitoringEngine.start()` with fake timers, confirms the first scheduled request times out at 2 seconds, and confirms the next cycle runs at 10 seconds. |
| Three scheduled failures create exactly one active incident; healthy recovery resolves it | **Not verified (database integration added)** | `app/api/src/__tests__/monitoring.integration.test.ts` now drives the actual scheduler against a controlled local HTTP service and checks persisted failure, incident, and recovery history. The integration suite was skipped here: no `AUTH_TEST_DATABASE_URL` was configured, and the Docker daemon was unavailable. |
| Controlled faulty demo-service release and recovery against PostgreSQL | **Not verified** | No Compose service fault/recovery or persisted PostgreSQL results are claimed for this run. Docker reported that its daemon was unavailable. |
| Issue #9 acceptance status | **Pending verification** | Do not close Issue #9 until the disposable-PostgreSQL scheduled integration test and real Compose failure/recovery rehearsal pass. |

## Phase 4 — F4: Logical Backup and Isolated Restore

| Criterion | Status | Actual Evidence |
|---|---|---|
| Timestamped logical backup and checksum | **Passed (mocked script test)** | `scripts/tests/backup-restore.test.sh` verifies timestamped dump naming and SHA-256 checksum handling with a mocked `docker` command; no real PostgreSQL backup was run. |
| Isolated restore, baseline comparison, and overwrite/tamper safety | **Passed (mocked script test)** | The same test exercises two isolated database creations, matching table/ID/value manifests, mismatch rejection, existing-target refusal, and checksum-tamper refusal. The actual PostgreSQL restore remains unverified. |
| API-container replacement preserves monitoring and incident records | **Not verified** | Requires a running disposable PostgreSQL/Compose environment; no container was replaced during this run. |
| Issue #12 acceptance status | **Pending verification** | Do not close Issue #12 until the live backup/restore comparison and API replacement rehearsal pass. |

## Future / In-Progress Features

| Feature | Status | Notes |
|---|---|---|
| F2 — Monitoring engine, incidents & dashboard | **In Progress (runtime acceptance pending)** | Dashboard and backend implementation exist. Timer-driven unit tests pass; Issue #9 still needs the disposable-PostgreSQL scheduled failure/recovery test and controlled demo-service rehearsal recorded above. |
| F3 — GitHub Actions CI, smoke checks & faulty PR test | **In Progress (Basic CI + auth DB tests)** | Passing today: checkout, Node 22, `npm ci`, disposable Postgres + migrations, backend lint/build/test, frontend lint/test/build, demo-service build, `docker compose config`. **Missing F3 items (Issue #11):** Hadolint step, `docker compose build`, full 5-service Compose startup & bounded readiness wait (≤120s), Nginx smoke tests (`healthcheck.sh` + `auth-smoke-test.sh`), failure log artifact upload (`if: failure()`), container cleanup (`if: always()`), and deliberately faulty PR test. |
| F4 — Persistence replacement test, `backup.sh` & `restore.sh` | **In Progress (live verification pending)** | Backup/restore tooling and mocked safety tests are present; real PostgreSQL restore and API-container replacement are not yet verified. |
| F5 — Versioned faulty release, `rollback.sh` & independent rehearsal | **Pending** | Phase 5 (script exits `1` as scaffold) |
| Trivy image security scan & Hadolint execution | **Not verified** | Not installed/executed in this environment; planned for CI / Phase 6 |
| Real-world pilot testing (29 Dec & 2 Jan) | **Pending** | Tracked in `docs/user-testing.md` |
