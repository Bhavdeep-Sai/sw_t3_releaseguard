# ReleaseGuard — Operations & Recovery Runbook

> **Status:** **TEMPLATE — Procedures NOT YET TESTED.**  
> Commands and verification steps below are placeholders to be finalized and verified during Phases 1, 4, and 5 (F1, F4, F5). Do not treat any procedure here as verified until actual execution evidence is recorded.

---

## 1. Prerequisites

- Docker Desktop / Docker Engine with Docker Compose v2
- Repository cloned locally
- `.env` created from `.env.example` with local dummy configuration (never commit `.env`)

---

## 2. Application Startup (F1)

*Status: Pending Phase 1 implementation.*

1. Copy environment template:
   - Placeholder: `cp .env.example .env` (or `Copy-Item .env.example .env` on PowerShell)
2. Start all five services (`nginx`, `frontend`, `api`, `postgres`, `demo-service`):
   - Planned command: `docker compose up -d --build --wait`
3. Verify the resolved Compose services match the exact five required names:
   - Planned command: `docker compose config --services`
4. Record startup time and output as F1 evidence.

---

## 3. Service Health Verification (F1 / F2)

*Status: Pending Phase 1 & Phase 2 implementation.*

- Confirm only `nginx` publishes a loopback host port (`127.0.0.1:8080:80`).
- Planned checks through Nginx:
  - Dashboard root: `http://127.0.0.1:8080/`
  - Readiness probe: `http://127.0.0.1:8080/api/ready` (must return HTTP `200` only when PostgreSQL is reachable)
  - Status endpoint: `http://127.0.0.1:8080/api/status`
- Planned script: `scripts/healthcheck.sh` *(scaffold only — not yet implemented)*

---

## 4. Inspecting Logs

*Status: Pending Phase 1 implementation.*

Planned Docker Compose log commands:
- All services: `docker compose logs --tail=100`
- Reverse proxy: `docker compose logs nginx`
- Backend API & monitor: `docker compose logs api`
- PostgreSQL: `docker compose logs postgres`
- Demo service: `docker compose logs demo-service`

---

## 5. Troubleshooting

*Status: Pending Phase 1 fault rehearsal.*

| Symptom | Where to Look | Planned Next Step |
|---|---|---|
| Dashboard unreachable on `localhost:8080` | `docker compose ps`, `docker compose logs nginx` | Verify `nginx` is running and port `8080` is not occupied. |
| `/api/ready` returns `503` | `docker compose logs api`, `docker compose logs postgres` | Confirm `postgres` is healthy and `DATABASE_URL` points to `postgres:5432`. |
| Monitoring shows `Unhealthy` | `docker compose logs demo-service`, `docker compose logs api` | Inspect last error, HTTP status, and confirm endpoint is allowlisted. |
| Container exited unexpectedly | `docker compose ps -a`, `docker compose logs <service>` | Review exit code and startup error before restarting. |

> **Database safety rule:** Never run `docker compose down -v` or delete the `pgdata` volume during troubleshooting.

---

## 6. PostgreSQL Backup and Restoration (F4)

*Status: Pending Phase 4 implementation.*

### 6.1 Creating a Logical Backup
- Planned script: `scripts/backup.sh` *(scaffold only — not yet implemented)*
- Capture baseline record counts, IDs, and sample values before creating the backup or replacing containers.

### 6.2 Restoring into an Isolated Test Database
- Planned script: `scripts/restore.sh` *(scaffold only — not yet implemented)*
- Restore strictly into a **separate isolated test database** (never overwrite the primary `pgdata` volume during verification).
- Compare restored record counts, IDs, and values against the baseline.

---

## 7. Known-Good Image Rollback (F5)

*Status: Pending Phase 5 implementation and independent rehearsal.*

1. **Confirm database compatibility first.** If database compatibility is uncertain, **STOP** and investigate rather than deleting or resetting PostgreSQL.
2. Check the recorded known-good release metadata (image tag or digest, commit ID, expected `/version` response, compatibility status) via the release record or `GET /api/releases`.
3. Update the target `demo-service` release configuration to the known-good image/version.
4. Redeploy only the affected service using the planned procedure (`scripts/rollback.sh` — *scaffold only*).
5. Record start and completion timestamps (target: restored within **2 minutes**).

---

## 8. Recovery Verification (F5)

*Status: Pending Phase 5 implementation and independent rehearsal.*

- Verify `demo-service` `/version` returns the expected known-good version.
- Verify `demo-service` `/health` returns HTTP `200`.
- Confirm ReleaseGuard detects recovery and closes the active incident automatically.
- Confirm existing monitoring records in PostgreSQL remain intact.
- Record actual command outputs and timing as F5 evidence.
