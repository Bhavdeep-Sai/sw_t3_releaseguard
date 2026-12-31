# ReleaseGuard — Operations & Recovery Runbook

> **Status:** Startup, health-check, and DB-readiness troubleshooting procedures (Sections 2–5) were **verified locally during Phase 1 (2026-12-21)**. Backup/restore and API-container replacement (Section 6) were **verified against an isolated disposable PostgreSQL/Compose project on 2026-12-30**. Rollback (Sections 7–8) remains **Pending — NOT YET TESTED**.

---

## 1. Prerequisites

- Docker Desktop / Docker Engine with Docker Compose v2
- `.env` copied from `.env.example`
- `secrets/postgres_password.txt` created locally (see `secrets/README.md`)

---

## 2. Application Startup (F1 — Verified Locally)

1. Copy environment template and create local secret file (PowerShell):
   ```powershell
   Copy-Item .env.example .env
   Set-Content -Path secrets\postgres_password.txt -Value "local_dev_change_me" -NoNewline
   ```
2. Start all five services (`postgres`, `api`, `demo-service`, `frontend`, `nginx`):
   ```powershell
   docker compose up -d --build --wait
   ```
3. Confirm resolved services match the exact five required names:
   ```powershell
   docker compose config --services
   ```

*Note: Second-person fresh-clone startup timing (≤ 5 minutes) remains pending.*

---

### Second-Person Fresh-Clone Rehearsal Checklist (Target: ≤ 5 Minutes)

To be performed independently by **Eswar (`@eswars86`)** or **Yashmieen (`@Yashmieen`)** on their own machine (do not fabricate results):

1. Clone fresh: `git clone https://github.com/Bhavdeep-Sai/sw_t3_releaseguard.git && cd sw_t3_releaseguard`
2. Create local config: copy `.env.example` → `.env` and create `secrets/postgres_password.txt`.
3. Start timer and run: `docker compose up -d --build --wait`
4. Stop timer once all five services report `healthy` in `docker compose ps`.
5. Run `scripts/healthcheck.sh` and `scripts/auth-smoke-test.sh` (or PowerShell equivalents).
6. Record: tester name, machine/OS, start time, elapsed time, `docker compose ps` output, and any friction encountered in `docs/EVIDENCE_CHECKLIST.md`.

---

## 3. Service Health Verification (F1 — Verified Locally)

- Confirm only `nginx` publishes a loopback host port (`127.0.0.1:8080->80/tcp`) via `docker compose ps`.
- Run `scripts/healthcheck.sh` and `scripts/auth-smoke-test.sh` via Git Bash:
  ```bash
  "C:\Program Files\Git\bin\bash.exe" scripts/healthcheck.sh
  "C:\Program Files\Git\bin\bash.exe" scripts/auth-smoke-test.sh
  ```
- API container startup automatically executes `node scripts/migrate-deploy.mjs` (`prisma migrate deploy`) before starting Express, preserving existing PostgreSQL data in `pgdata`.
- Expected exit code: `0` when all health/readiness and auth smoke checks pass.

---

## 4. Inspecting Logs (Verified Locally)

```powershell
docker compose logs --tail=100
docker compose logs --tail=50 nginx
docker compose logs --tail=50 api
docker compose logs --tail=50 postgres
docker compose logs --tail=50 demo-service
docker compose logs --tail=50 frontend
```

---

## 5. Troubleshooting (Verified Locally via Controlled DB Outage)

See [docs/TROUBLESHOOTING.md](TROUBLESHOOTING.md) for the full troubleshooting matrix and internal connectivity checks.

| Symptom | Where to Look | Action |
|---|---|---|
| Dashboard unreachable on `localhost:8080` | `docker compose ps`, `docker compose logs nginx` | Verify `nginx` is healthy and port `8080` is free. |
| `/api/ready` returns `503` (`database: "disconnected"`) | `docker compose logs api`, `docker compose logs postgres` | Confirm `postgres` is running & healthy; check for `readiness_check_failed` (`connection_failed` or `timeout`). Restart with `docker compose start postgres`. |
| `demo-service` unreachable from `api` | `docker compose exec api wget -qO- http://demo-service:8080/live` | Confirm both services are on `releaseguard-net`. |

> **Database safety rule:** Never run `docker compose down -v`, `prisma migrate reset`, or `prisma db push --force-reset` during troubleshooting.

---

## 6. PostgreSQL Backup and Restoration (F4)

`scripts/backup.sh` creates a timestamped custom-format logical backup in `backups/` and a SHA-256 sidecar. The PostgreSQL password is read inside the database container; do not pass it on the command line or include it in logs. The script does not stop services or modify the PostgreSQL data volume.

**Verification (2026-12-30):** A disposable Compose project produced a timestamped backup and checksum; restoration compared all seven public tables' counts, IDs, and row values between isolated baseline and restore databases. Replacing the API container preserved prior health-check IDs/values and incident history. The primary Compose project's database was not used for these tests.

Run from the repository root in Git Bash:

```bash
scripts/backup.sh
```

To select another output directory, set `BACKUP_DIR`. Keep backups and checksums private; the dump contains all application data.

Restore only into a new isolated test database. The target must start with `releaseguard_restore_`; the script derives a separate `releaseguard_baseline_` database. It verifies the checksum and PostgreSQL custom-archive structure before creating either database, refuses either database if it already exists, restores the same archive into both databases, and compares each public table's row count, sorted primary-key values, and complete row-value digest. It never restores to `POSTGRES_DB`, drops a database, or overwrites an existing database. Both isolated databases are retained for inspection.

```bash
BACKUP_FILE='backups/releaseguard-REPLACE_WITH_TIMESTAMP.dump'
RESTORE_DB="releaseguard_restore_$(date -u +%Y%m%dT%H%M%SZ)"
scripts/restore.sh "$BACKUP_FILE" "$RESTORE_DB"
```

Replace the `BACKUP_FILE` value with an existing timestamped dump and choose a unique restore suffix of no more than 41 characters. Verify the printed table-count comparison before treating a restore as successful. The isolated test databases are retained; only remove a database later through an explicitly reviewed, separate cleanup procedure.

---

## 7. Known-Good Image Rollback (F5 — Pending)

*Status: Pending Phase 5 implementation (`scripts/rollback.sh` is a non-zero scaffold).*

1. Confirm database compatibility first. If uncertain, **STOP** rather than deleting or resetting PostgreSQL.
2. Check recorded known-good release metadata.
3. Update `demo-service` to the compatible known-good versioned image (`releaseguard-demo:good-v1`).

---

## 8. Recovery Verification (F5 — Pending)

*Status: Pending Phase 5 implementation and independent rehearsal.*
