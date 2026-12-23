# ReleaseGuard

**Deploy. Monitor. Recover.**

A lightweight, self-hosted application reliability and incident management platform for student development teams.

> **Project Status:** **Phase 1 (F1 Infrastructure) Implemented & Locally Verified** on branch `feat/f1-compose-stack`. Monitoring dashboard (F2), GitHub Actions CI (F3), backup/restore (F4), and manual rollback (F5) remain pending.

---

## Problem Statement

Small software development teams and university project teams often lack a centralised way to verify deployments, monitor application availability, and recover from unexpected failures. See [docs/PROBLEM_STATEMENT.md](docs/PROBLEM_STATEMENT.md) for the full statement extracted from PRD v1.3.

---

## Implemented Architecture (Phase 1 / F1)

![ReleaseGuard System Architecture (PRD v1.3)](docs/images/architecture.png)

Five Docker Compose services on a dedicated internal network (`releaseguard-net`):

| Service | Internal Port | Host Port | Image | Purpose |
|---|---|---|---|---|
| `nginx` | `80` | `127.0.0.1:8080:80` | `nginx:1.27-alpine` | Single entry point & reverse proxy (`/` → `frontend:80`, `/api/` → `api:3000` preserving prefix) |
| `frontend` | `80` | None | `releaseguard-frontend:phase1` | React + TypeScript + Vite + Tailwind Phase 1 status screen |
| `api` | `3000` | None | `releaseguard-api:phase1` | Express + TypeScript + Prisma API (`/api/health`, `/api/ready`) |
| `postgres` | `5432` | None | `postgres:16.8-alpine` | PostgreSQL with named volume `pgdata` & secret file auth |
| `demo-service` | `8080` | None | `releaseguard-demo:good-v1` | Controlled demo app (`/live`, `/health`, `/version`, initial `1.0.0`) |

Only `nginx` publishes a loopback host port. All other services communicate internally using Compose DNS names. Nginx uses Docker's embedded DNS (`127.0.0.11 valid=10s`) with variable-based `proxy_pass` so container replacements are picked up automatically.

---

## Prerequisites

- **Docker Desktop** (with Docker Compose v2) running
- **Git**

Node.js, Prisma, and PostgreSQL do **not** need to be installed on the host to run the containerised stack.

---

## Local Setup (Windows + Docker Desktop + PowerShell)

```powershell
# 1. Copy the safe environment template (no secrets inside)
Copy-Item .env.example .env

# 2. Create the local gitignored PostgreSQL password file
Set-Content -Path secrets\postgres_password.txt -Value "local_dev_change_me" -NoNewline
```

On **Git Bash / WSL**:

```bash
cp .env.example .env
printf '%s' 'local_dev_change_me' > secrets/postgres_password.txt
```

See [secrets/README.md](secrets/README.md) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for full details.

---

## Starting the Stack

```powershell
docker compose up -d --build --wait
```

Check running services and port bindings:

```powershell
docker compose config --services
docker compose ps
```

### URLs

- **Dashboard:** http://localhost:8080/
- **API Liveness:** http://localhost:8080/api/health (`200` when Express process is running)
- **API Readiness:** http://localhost:8080/api/ready (`200` when PostgreSQL `SELECT 1` succeeds; `503` otherwise)

---

## Verification & Health Checks

### Git Bash / WSL
```bash
bash scripts/healthcheck.sh
```

### Windows PowerShell
```powershell
Invoke-WebRequest -Uri http://127.0.0.1:8080/ -UseBasicParsing -TimeoutSec 5 | Select-Object StatusCode
Invoke-RestMethod -Uri http://127.0.0.1:8080/api/health -TimeoutSec 5
Invoke-RestMethod -Uri http://127.0.0.1:8080/api/ready -TimeoutSec 5
```

---

## Log Inspection

```powershell
docker compose logs --tail=100
docker compose logs --tail=50 api
docker compose logs --tail=50 postgres
docker compose logs --tail=50 nginx
docker compose logs --tail=50 demo-service
```

---

## Safe Shutdown

```powershell
docker compose down
```

> **Database Safety:** Never run `docker compose down -v`, `prisma migrate reset`, or `prisma db push --force-reset` on your development stack — doing so deletes the `pgdata` volume.

---

## Known Phase 1 Limitations

- Frontend displays live infrastructure status (`/api/health` and `/api/ready`); full monitoring dashboard and incident UI arrive in Phase 2 (F2).
- `api` uses a minimal `SystemMeta` Prisma model so client generation succeeds; monitoring, incident, and release models arrive in Phase 2 (F2).
- `.github/workflows/ci.yml`, `scripts/backup.sh`, `scripts/restore.sh`, and `scripts/rollback.sh` remain scaffolds pending Phases 3–5.
- Second-person fresh-clone startup rehearsal (≤ 5 minutes) remains **Pending** until executed by another team member.

---

## Team DevGuards

| Member | Role | Feature Ownership |
|---|---|---|
| **Emparala Bhavdeep Sai** | Team Lead & DevOps Engineer | F1, F3, F5 lead |
| **Eswar** | Backend & Reliability Engineer | F2 backend, F4 lead |
| **Yashmieen** | Frontend & Product Engineer | F2 frontend lead |
| **Anubhav** | Faculty Mentor | Review & guidance |

---

## Key Documentation

- [docs/PRD.md](docs/PRD.md) — Authoritative PRD v1.3
- [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md) — Technical implementation plan
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Phase 1 deployment guide
- [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) — Diagnostics & controlled DB failure guide
- [docs/runbook.md](docs/runbook.md) — Operations & recovery runbook
- [docs/decisions.md](docs/decisions.md) — Architecture & technical decision log (D-01–D-15)
- [docs/EVIDENCE_CHECKLIST.md](docs/EVIDENCE_CHECKLIST.md) — Real verification evidence tracker
- [docs/user-testing.md](docs/user-testing.md) — Pilot testing template
