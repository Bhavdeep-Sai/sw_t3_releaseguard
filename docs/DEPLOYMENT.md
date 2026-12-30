# ReleaseGuard — Phase 1 Deployment Guide

> **Scope:** Repeatable local deployment of the five-service ReleaseGuard foundation stack (F1).  
> **Host prerequisites:** Docker Desktop (with Docker Compose v2) and Git. Node.js, Prisma, and PostgreSQL do **not** need to be installed on the host to run the containerised stack.

---

## 1. Prerequisites (Windows + Docker Desktop + PowerShell)

1. Install **Docker Desktop for Windows** and ensure the Docker engine is running (`docker compose version`).
2. Clone the repository and open PowerShell in the repository root.

---

## 2. Local Environment Configuration

Create your local `.env` and the service-scoped PostgreSQL secret file (both are gitignored and must never be committed):

```powershell
# 1. Copy the safe environment template
Copy-Item .env.example .env

# 2. Create the local dummy password file for PostgreSQL
Set-Content -Path secrets\postgres_password.txt -Value "local_dev_change_me" -NoNewline
```

On **Git Bash / WSL / Linux / macOS**:

```bash
cp .env.example .env
printf '%s' 'local_dev_change_me' > secrets/postgres_password.txt
```

> Never commit `.env` or `secrets/postgres_password.txt`. See `secrets/README.md` for details.

---

## 3. Starting the Complete Stack

From the repository root:

```powershell
docker compose up -d --build --wait
```

Verify the resolved service list matches the exact five required services:

```powershell
docker compose config --services
```

Expected services: `postgres`, `api`, `demo-service`, `frontend`, `nginx`.

Check container health and port bindings:

```powershell
docker compose ps
```

Only `nginx` should publish a loopback host port: `127.0.0.1:8080->80/tcp`.

---

## 4. Access URLs

- **Dashboard:** http://localhost:8080/
- **API Liveness:** http://localhost:8080/api/health
- **API Readiness (real DB check):** http://localhost:8080/api/ready

`frontend`, `api`, `postgres`, and `demo-service` are internal-only on `releaseguard-net`.

---

## 5. Health Check Verification

### Git Bash or WSL

```bash
bash scripts/healthcheck.sh
```

### Windows PowerShell equivalent

```powershell
Invoke-WebRequest -Uri http://127.0.0.1:8080/ -UseBasicParsing -TimeoutSec 5 | Select-Object StatusCode
Invoke-RestMethod -Uri http://127.0.0.1:8080/api/health -TimeoutSec 5
Invoke-RestMethod -Uri http://127.0.0.1:8080/api/ready -TimeoutSec 5
```

---

## 6. Safe Shutdown (Preserving Data)

Stop containers while **preserving** the `pgdata` PostgreSQL volume:

```powershell
docker compose down
```

> **NEVER** run `docker compose down -v` during normal development or troubleshooting — `-v` deletes the `pgdata` volume and all persisted records.

---

## 7. Known Phase 1 Limitations

- The frontend includes the Phase 2 monitoring dashboard; controlled scheduled-failure and recovery acceptance evidence is tracked in `docs/EVIDENCE_CHECKLIST.md`.
- The API includes Prisma monitoring and incident models. Release metadata remains part of Phase 5 (F5).
- Logical backup/restore and API-container replacement were verified against an isolated disposable PostgreSQL/Compose project on 2026-12-30. The primary Compose project's database was not used. Rollback (`scripts/rollback.sh`) and remaining GitHub Actions CI work remain pending.
- A second team member must still complete the timed fresh-clone startup rehearsal (target ≤ 5 minutes).
