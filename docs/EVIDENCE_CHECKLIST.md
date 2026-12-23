# ReleaseGuard — Evidence Checklist

> Status legend: **Passed** | **Failed** | **Pending** | **Not verified**  
> Last updated: 2026-12-21 (Phase 1 / F1 local verification on `feat/f1-compose-stack`)

---

## Phase 1 — F1: Repeatable Deployment, Routing & Readiness

| Criterion | Status | Actual Evidence |
|---|---|---|
| Exact five Compose services (`postgres`, `api`, `demo-service`, `frontend`, `nginx`) | **Passed** | `docker compose config --services` returned exact 5 names; exit code `0`. |
| Dedicated network named `releaseguard-net` | **Passed** | Created and attached to all 5 services (`docker-compose.yml`). |
| PostgreSQL uses named volume `pgdata` | **Passed** | `sw_t3_releaseguard_pgdata` created and preserved after `postgres` stop/start. |
| Only `nginx` publishes a loopback host port | **Passed** | `docker compose ps` shows only `nginx` with `127.0.0.1:8080->80/tcp`; others internal only. |
| One command starts full stack (`docker compose up -d --build --wait`) | **Passed** | Built and started all 5 services to `healthy` status in 2m41s. |
| Frontend loads via `http://localhost:8080/` | **Passed** | HTTP `200`, HTML contains `ReleaseGuard`. |
| Nginx forwards `/api/` to `api:3000` (prefix preserved) | **Passed** | `/api/health` and `/api/ready` both routed and responded via Nginx. |
| `/api/ready` executes real PostgreSQL `SELECT 1` | **Passed** | Returns `200` (`database: "connected"`) when Postgres is up; `503` (`database: "disconnected"`) when stopped. |
| `demo-service` responds internally (`releaseguard-demo:good-v1`) | **Passed** | `api` fetched `/live`, `/health`, and `/version` (`1.0.0`) over `releaseguard-net`. |
| `scripts/healthcheck.sh` passes when healthy & fails when DB down | **Passed** | Git Bash runs returned `baseline_exit=0`, `failure_exit=1`, `recovery_exit=0`. |
| Controlled DB failure & recovery verified via logs | **Passed** | Stopping `postgres` logged `connection_failed` (3ms) and `timeout` (2003ms) with HTTP `503`; restarting restored `healthy` and HTTP `200`. |
| Automated API tests (Vitest + Supertest) | **Passed** | `5/5` tests passed (`GET /api/health`, `/api/ready` connected, `/api/ready` 503 sanitized, `/api/ready` timeout, 404 JSON). |
| Frontend & API ESLint + TypeScript build | **Passed** | `app/frontend` lint + Vite build passed; `app/api` lint + `prisma generate && tsc` passed; `app/demo-service` `tsc` passed. |
| No real credentials tracked in Git | **Passed** | `.env` and `secrets/postgres_password.txt` are gitignored; `.env.example` contains placeholders only. |
| Second-person fresh-clone startup rehearsal (≤ 5 min) | **Pending** | Must be performed and timed by another team member (e.g., Eswar or Yashmieen). |
| Live browser visual check of frontend error/recovery state | **Not verified** | Verified via HTTP/HTML/script checks; manual browser click-through pending operator check. |

---

## Future Phases (Not Started)

| Feature | Status | Notes |
|---|---|---|
| F2 — Monitoring engine, incidents & read-only dashboard | **Pending** | Phase 2 |
| F3 — GitHub Actions CI, smoke checks & faulty PR test | **In Progress (Basic CI only)** | Basic CI workflow (`.github/workflows/ci.yml`, job `Verify Application`) added for issue #11; full-stack Compose startup in CI, Nginx smoke tests, Hadolint, controlled failure testing, and failure log retention remain **Pending**. |
| F4 — Persistence replacement test, `backup.sh` & `restore.sh` | **Pending** | Phase 4 (scripts exit `1` as scaffolds) |
| F5 — Versioned faulty release, `rollback.sh` & independent rehearsal | **Pending** | Phase 5 (script exits `1` as scaffold) |
| Trivy image security scan & Hadolint execution | **Not verified** | Not installed/executed in this environment; planned for CI / Phase 6 |
| Real-world pilot testing (29 Dec & 2 Jan) | **Pending** | Tracked in `docs/user-testing.md` |
