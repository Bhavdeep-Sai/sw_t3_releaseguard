# ReleaseGuard — Evidence Checklist

> Status legend: **Passed** | **Failed** | **Pending** | **Not verified**  
> Last updated: 2026-12-31 (Phase 4: live Playwright 9/9 E2E, screenshots & 20-run warm p95 verified)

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
| Interactive manual browser walkthrough of UI | **Passed (automated Playwright Chromium)** | All 9 Playwright scenarios executed against live Nginx + API + PostgreSQL stack (`9 passed, 0 failed, 0 skipped`, `5.3s`). Genuine screenshots saved in `docs/images/`. See `docs/evidence/E2E-results.md`. |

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
| F2 — Monitoring engine, incidents & dashboard | **Acceptance verified locally** | Merged across **PR #27, #29, #34, #35**. Live API verification on 2026-12-30 (`918a7ee`) confirmed migrations applied, unauth `401`, auth `200` on `/api/status`, `/api/services`, `/api/services/:id/checks?limit=5`, and `/api/incidents`. Timer/timeout tests, PostgreSQL integration tests (**42/42** in CI), controlled faulty release detection (`failureCount=3` in **23.66s**), recovery resolution, and API-replacement persistence passed in the isolated verification project. |
| F3 — GitHub Actions CI, smoke checks & faulty PR test | **In Progress (Local Trivy & failure-guard passed; remote faulty PR pending)** | PR #39 merged: `Verify Application` runs Hadolint, disposable Postgres + migrations, lint/build/tests, `docker compose build`, 5-service startup, port check, Nginx smoke tests, failure log upload, and `if: always()` cleanup. **Phase 3 additions (local):** Trivy (`aquasec/trivy:0.58.1`) JSON + SARIF scanning + CRITICAL gate added to `.github/workflows/ci.yml` (`trivy-security-reports-<run_id>`, 14-day retention) and controlled `CI_SIMULATE_FAILURE` guard verified locally (`exit 0` normal, `exit 1` injected). See `docs/evidence/F3-failure-injection.md` & `docs/GITHUB_BRANCH_PROTECTION.md`. **Still pending:** remote push & deliberately faulty PR test; adding `Verify Application` to `protect-main`. |
| F4 — Persistence replacement test, `backup.sh` & `restore.sh` | **Acceptance verified locally** | Live logical backup, SHA-256 checksum, isolated dual-DB restore comparison (7 tables), and API-container replacement passed against the disposable verification project. Mocked unit suite `scripts/tests/backup-restore.test.sh` passed (`exit 0`). |
| F5 — Versioned faulty release, `rollback.sh` & independent rehearsal | **In Progress (Local rehearsal passed; independent rehearsal pending)** | `docs/releases.json` (`good-v1`: `sha256:364f1c54…f277`, `bad-v1`: `sha256:67c7a5b3…752`), `scripts/rollback.sh`, and `scripts/tests/rollback.test.sh` (**12/12 passed**). Live rehearsal on 2026-12-31: baseline `users=6, health_checks=13, incidents=0`; deployed `bad-v1` (`1.1.0-faulty`, `/live` `200`, `/health` `503`); monitor opened **1 `ACTIVE` incident** in **15.3s**; `scripts/rollback.sh --target demo-good-v1` restored `1.0.0` in **10s** (`< 120s` target); monitor resolved incident (`active=0, resolved=1`); final `users=6, health_checks=17, incidents=1`, `/version` `1.0.0`, `/health` `200`. **Still pending:** independent second-person timed rollback rehearsal (< 2 min). |
| Trivy image security scan & remediation | **Passed (local hardened scans)** | After `apk upgrade --no-cache` and removing unused bundled `npm`/`npx` from Node runtime images: `releaseguard-frontend:phase1` = **0** CVEs, `releaseguard-demo:good-v1` = **0** CVEs, `releaseguard-api:phase1` = **8** CVEs (**0 CRIT, 2 HIGH** transitive Express deps documented with expiry `2027-01-15` in `docs/SECURITY_SCANNING.md`). Total dropped **404 → 8** (CRIT **5 → 0**). |
| Live Playwright E2E (all 9 scenarios) & screenshots | **Passed** | `app/frontend/e2e/monitoring.spec.ts` run against live 5-service stack: **9 passed, 0 failed, 0 skipped (`5.3s`)**. Controlled lifecycle verified (`good-v1` Healthy → `bad-v1` Unhealthy + active incident → `rollback.sh` 12s → `good-v1` Healthy + resolved incident). Screenshots saved under `docs/images/` (`login.png`, `register.png`, `dashboard-healthy.png`, `dashboard-incident.png`, `dashboard-recovered.png`, `incident-history.png`). See `docs/evidence/E2E-results.md`. |
| Warm dashboard render performance (20 runs, p95 ≤ 2,000 ms) | **Passed** | Chromium `161.0.8219.4` at `1280×800`: **min `80.70 ms`**, **median `85.33 ms`**, **mean `89.90 ms`**, **p95 `107.63 ms`**, **max `126.31 ms`** (≤ `2,000 ms` target). Confirmed in Playwright suite (`p95 = 65.8 ms`). See `docs/evidence/performance-results.md`. |
| Real-world pilot testing (2–3 student developers) | **Pending** | Planned sessions (29 Dec / 2 Jan) awaiting verifiable participant notes (`P1`–`P3`), consent records, and genuine feedback in `docs/user-testing.md`. |
| Independent fresh-clone rehearsal (≤ 5 min) | **Pending** | Prepared via `docs/evidence/PHASE5_TEAM_HANDOFF.md` and `docs/evidence/independent-rehearsal.md`. Must be completed independently by Eswar or Yashmieen. |
| Independent rollback rehearsal (< 120s) | **Pending** | Prepared via `docs/evidence/PHASE5_TEAM_HANDOFF.md` and `docs/evidence/independent-rehearsal.md`. Prior 12s self-run is not counted as independent evidence. |
