# ReleaseGuard — Independent Human Rehearsal Evidence (Phase 5)

> **Overall Status:** **Pending** — awaiting independent execution by a teammate who did not perform the original implementation.  
> **Note:** Prior self-verification by Bhavdeep (e.g., 12s local rollback in Phase 4) is **not** counted as independent evidence.

---

## 1. Purpose & Acceptance Criteria

| Requirement | Acceptance Criterion | Current Status |
|---|---|---|
| Fresh-clone startup rehearsal | Independent teammate clones into a new directory and brings all 5 services to `healthy` in **≤ 5 minutes** | **Pending** |
| Independent rollback rehearsal | Independent teammate deploys `bad-v1`, observes incident, and restores `demo-good-v1` via `scripts/rollback.sh` in **< 120 seconds** with DB records preserved | **Pending** |

---

## 2. Rehearsal Metadata

| Field | Value |
|---|---|
| Branch | `feat/releaseguard-final-completion` |
| Commit tested | `Pending` (current committed base: `cfb3f84`; regenerate bundle after committing Phase 1–5 local changes before handoff) |
| Teammate (not original implementer) | `Pending` (Eswar `@eswars86` or Yashmieen `@Yashmieen`) |
| Date | `Pending (YYYY-MM-DD)` |
| Machine / OS | `Pending` |
| Docker / Compose version | `Pending` |
| Bundle transfer duration (excluded from setup timer) | `Pending` |

---

## 3. Fresh-Clone Startup Rehearsal (Target: ≤ 5 Minutes)

### Steps Executed
1. Clone from the verified Git bundle into a brand-new directory:
   ```bash
   git clone releaseguard-phase5.bundle releaseguard-fresh-clone
   cd releaseguard-fresh-clone
   ```
2. Configure local environment from `.env.example` and create `secrets/postgres_password.txt`.
3. **Start timer** and run:
   ```bash
   docker compose up -d --build --wait
   ```
4. **Stop timer** when all five services (`postgres`, `api`, `demo-service`, `frontend`, `nginx`) report `healthy`.
5. Run health & smoke verification:
   ```bash
   bash scripts/healthcheck.sh
   bash scripts/auth-smoke-test.sh
   ```
6. Open `http://127.0.0.1:8080` through Nginx, sign in, and confirm the dashboard loads.

### Recorded Results

| Check | Result |
|---|---|
| Start time | `Pending` |
| End time | `Pending` |
| **Actual elapsed duration** | **`Pending` (target: ≤ 5 min)** |
| `docker compose ps` (all 5 healthy, only `nginx` on `127.0.0.1:8080`) | `Pending` |
| `GET /api/health` (`200`) | `Pending` |
| `GET /api/ready` (`200`, `database: "connected"`) | `Pending` |
| Frontend dashboard loads via Nginx | `Pending` |
| `scripts/healthcheck.sh` exit code | `Pending` |
| `scripts/auth-smoke-test.sh` exit code | `Pending` |

### Command Outputs / Relevant Logs
```text
Pending — paste genuine terminal output here.
```

---

## 4. Independent Rollback Rehearsal (Target: < 120 Seconds)

### Safety Rules
- Never run `docker compose down -v`.
- Never delete or reset PostgreSQL volumes (`pgdata`).
- Never use production data.
- Always restore `demo-good-v1` after the rehearsal.
- If rollback fails, stop and investigate rather than hiding the failure.

### Steps Executed
1. Confirm known-good release (`demo-good-v1`, version `1.0.0`) is running and record baseline DB records (stable IDs and key values, not only row counts):
   ```bash
   docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT id, name, \"currentStatus\", \"consecutiveFailures\" FROM monitored_services ORDER BY id;"'
   docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT id, status, \"failureCount\", \"openedAt\", \"closedAt\" FROM incidents ORDER BY \"openedAt\";"'
   ```
2. Build (if not present) and deploy the faulty release:
   ```bash
   docker build -t releaseguard-demo:bad-v1 \
     --build-arg APP_VERSION=1.1.0-faulty \
     --build-arg RELEASE_HEALTH_MODE=faulty \
     ./app/demo-service
   DEMO_IMAGE=releaseguard-demo:bad-v1 DEMO_APP_VERSION=1.1.0-faulty \
     docker compose up -d --no-build --wait demo-service
   ```
3. Verify `/live` remains `200` while `/health` returns `503`.
4. Wait ~30–35s for monitoring to record 3 consecutive failures and open an `ACTIVE` incident.
5. Confirm the dashboard shows `Unhealthy` and the `ACTIVE` incident.
6. Execute rollback and time it:
   ```bash
   time bash scripts/rollback.sh --target demo-good-v1 --timeout 120
   ```
7. Wait ~15s for the next monitoring check and confirm the incident transitions to `RESOLVED`.
8. Re-run the baseline SQL queries and compare record IDs and values.

### Recorded Results

| Check | Result |
|---|---|
| Version before faulty deploy | `Pending` |
| Faulty release `/live` status | `Pending` (expected: `200`) |
| Faulty release `/health` status | `Pending` (expected: `503`) |
| Active incident observed on dashboard | `Pending` |
| **Actual rollback duration** | **`Pending` (target: < 120s)** |
| Version after rollback | `Pending` (expected: `1.0.0`) |
| Incident state after recovery | `Pending` (expected: `RESOLVED`) |
| Baseline vs post-rollback DB record IDs & values | `Pending` |
| Issues encountered | `Pending` |
| Final result | **`Pending`** |

### Command Outputs & Database Comparison
```text
Pending — paste genuine rollback output and pre/post SQL comparison here.
```
