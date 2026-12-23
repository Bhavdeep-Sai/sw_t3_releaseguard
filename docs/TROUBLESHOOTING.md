# ReleaseGuard — Troubleshooting Guide (Phase 1 / F1)

Use these diagnostic commands to inspect faults without deleting PostgreSQL data.

> **Safety Rule:** Never run `docker compose down -v`, `prisma migrate reset`, or `prisma db push --force-reset` when diagnosing issues.

---

## 1. Quick Diagnostic Commands

```powershell
# Service status and health checks
docker compose ps

# Inspect recent logs across all services
docker compose logs --tail=100

# Inspect a specific service
docker compose logs --tail=100 nginx
docker compose logs --tail=100 api
docker compose logs --tail=100 postgres
docker compose logs --tail=100 demo-service
docker compose logs --tail=100 frontend
```

---

## 2. Common Issues

| Symptom | Likely Cause | Diagnostic Command | Resolution |
|---|---|---|---|
| `docker compose up` complains about missing `secrets/postgres_password.txt` | Local secret file not created | `Test-Path secrets\postgres_password.txt` | Follow `secrets/README.md` to create the local dummy password file. |
| `http://localhost:8080/` unreachable | `nginx` not running or port `8080` already in use | `docker compose ps`; `docker compose logs nginx` | Confirm `nginx` is healthy or change `NGINX_HOST_PORT` in `.env`. |
| `/api/ready` returns HTTP `503` | PostgreSQL stopped, unreachable, or password mismatch | `docker compose logs api`; `docker compose logs postgres` | Confirm `postgres` is `healthy` and `POSTGRES_PASSWORD_FILE` matches the secret file used when `pgdata` was initialized. |
| `/api/health` returns `502 Bad Gateway` after replacing `api` | Transient DNS cache or `api` still booting | `docker compose logs nginx`; `docker compose logs api` | Wait up to 10s (Nginx uses Docker DNS `127.0.0.11 valid=10s`) and verify `api` is healthy. |
| `demo-service` unreachable from `api` | Wrong service name or network mismatch | `docker compose exec api wget -qO- http://demo-service:8080/live` | Confirm both services are attached to `releaseguard-net`. |

---

## 3. Verifying Internal Connectivity (No Extra Host Ports)

```powershell
# Check api -> postgres DNS & TCP connectivity
docker compose exec api node -e "const n=require('net');const s=n.connect(5432,'postgres',()=>{console.log('postgres reachable');s.end()});s.on('error',e=>{console.error(e.message);process.exit(1)})"

# Check api -> demo-service HTTP endpoints
docker compose exec api wget -qO- http://demo-service:8080/live
docker compose exec api wget -qO- http://demo-service:8080/health
docker compose exec api wget -qO- http://demo-service:8080/version
```

---

## 4. Controlled Database Failure & Recovery Procedure

Use this safe test on a local development stack to confirm real readiness probing:

1. Temporarily stop PostgreSQL (preserves container & `pgdata` volume):
   `docker compose stop postgres`
2. Verify `/api/health` still returns HTTP `200`, while `/api/ready` returns HTTP `503` (`database: "disconnected"`).
3. Check the frontend at `http://localhost:8080/` (click Refresh or wait up to 10s) to confirm it displays **Not Ready**.
4. Inspect `docker compose logs --tail=20 api` for `readiness_check_failed`.
5. Restart PostgreSQL: `docker compose start postgres`
6. Wait until `docker compose ps` shows `postgres` is `healthy`, then confirm `/api/ready` returns HTTP `200` and the frontend recovers.
