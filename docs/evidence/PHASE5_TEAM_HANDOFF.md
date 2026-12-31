# ReleaseGuard — Phase 5 Teammate Handoff Guide

This guide explains how **Eswar (`@eswars86`)** or **Yashmieen (`@Yashmieen`)** can independently complete the remaining Phase 5 human-verification requirements for ReleaseGuard without pushing anything to GitHub yet.

---

## Why Independent Rehearsals Are Required

Automated tests and self-runs by the original implementer prove the code works locally, but the PRD requires **independent human evidence**:

1. **Fresh-clone startup rehearsal** completed by a teammate in **≤ 5 minutes**.
2. **Live rollback rehearsal** completed by a teammate in **< 120 seconds**.
3. **Pilot testing feedback** from **2–3 student developers** (genuine observations, anonymized unless consented).

Do **not** mark any item as passed until it has actually been executed and recorded.

---

## Step 1 — Obtain the Local Branch via Git Bundle

> **Important bundle note:** The generated `../releaseguard-phase5.bundle` currently contains committed history up to `cfb3f84` on `feat/releaseguard-final-completion`. Because Phase 1–5 local edits are currently **uncommitted**, commit the approved changes locally (without pushing) and regenerate the bundle before transferring it to a teammate:
> ```bash
> git bundle create ../releaseguard-phase5.bundle feat/releaseguard-final-completion
> git bundle verify ../releaseguard-phase5.bundle
> ```

Transfer `releaseguard-phase5.bundle` to your teammate via an approved local method (e.g., USB drive, local network share, or approved college file transfer). **Do not commit the bundle or push it to GitHub.**

On the teammate's machine:

```bash
git clone /path/to/releaseguard-phase5.bundle releaseguard-fresh-clone
cd releaseguard-fresh-clone
git checkout feat/releaseguard-final-completion
git log -1 --oneline
```

---

## Step 2 — Perform the Fresh-Clone Startup Rehearsal (≤ 5 Minutes)

Record the bundle transfer time separately (it does **not** count toward the 5-minute setup timer).

1. Copy `.env.example` to `.env`:
   - PowerShell: `Copy-Item .env.example .env`
   - Bash: `cp .env.example .env`
2. Create `secrets/postgres_password.txt` with a local development password (never commit it):
   - PowerShell: `Set-Content -Path secrets\postgres_password.txt -Value "local_dev_change_me" -NoNewline`
   - Bash: `printf 'local_dev_change_me' > secrets/postgres_password.txt`
3. **Start the timer**, then run:
   ```bash
   docker compose up -d --build --wait
   ```
4. **Stop the timer** once `docker compose ps` shows all 5 services (`postgres`, `api`, `demo-service`, `frontend`, `nginx`) as `healthy`.
5. Run verification:
   ```bash
   bash scripts/healthcheck.sh
   bash scripts/auth-smoke-test.sh
   ```
   *(On Windows, use `"C:\Program Files\Git\bin\bash.exe"` instead of `bash`.)*
6. Open `http://127.0.0.1:8080`, register/sign in with a disposable local account, and confirm the dashboard renders.

Record results in [independent-rehearsal.md](./independent-rehearsal.md) (Section 3).

---

## Step 3 — Perform the Independent Rollback Rehearsal (< 120 Seconds)

**Safety rules:** Never run `docker compose down -v`, never delete `pgdata`, never use production data, and always restore `demo-good-v1` afterward.

1. Record the pre-rehearsal DB baseline (stable IDs and values):
   ```bash
   docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT id, name, \"currentStatus\", \"consecutiveFailures\" FROM monitored_services ORDER BY id;"'
   docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT id, status, \"failureCount\", \"openedAt\", \"closedAt\" FROM incidents ORDER BY \"openedAt\";"'
   ```
2. Build and deploy the faulty release (`demo-bad-v1`):
   ```bash
   docker build -t releaseguard-demo:bad-v1 \
     --build-arg APP_VERSION=1.1.0-faulty \
     --build-arg RELEASE_HEALTH_MODE=faulty \
     ./app/demo-service
   DEMO_IMAGE=releaseguard-demo:bad-v1 DEMO_APP_VERSION=1.1.0-faulty \
     docker compose up -d --no-build --wait demo-service
   ```
3. Confirm `/live` stays `200` and `/health` returns `503` (from inside `api`):
   ```bash
   docker compose exec -T api node -e "Promise.all(['/live','/health','/version'].map(p=>fetch('http://demo-service:8080'+p).then(async r=>p+'='+r.status+' '+await r.text()))).then(r=>console.log(r.join(' | ')))"
   ```
4. Wait ~30–35 seconds for the monitor to open an `ACTIVE` incident. Confirm `Unhealthy` + `ACTIVE` incident appear on `http://127.0.0.1:8080`.
5. Run and time the rollback:
   ```bash
   time bash scripts/rollback.sh --target demo-good-v1 --timeout 120
   ```
6. Wait ~15 seconds for the monitor to resolve the incident. Refresh the dashboard and confirm `Healthy` + `RESOLVED`.
7. Re-run step 1's SQL queries and confirm all pre-existing record IDs and values remain intact.

Record results in [independent-rehearsal.md](./independent-rehearsal.md) (Section 4).

---

## Step 4 — Participate in Pilot Testing (2–3 Student Developers)

Follow the uncoached task list and feedback questions in [user-testing.md](../user-testing.md).

- Do **not** coach participants through every click.
- Keep participant IDs anonymous (`P1`, `P2`, `P3`) unless they explicitly consent to being named.
- Do **not** collect passwords or personal credentials.
- Record **only** genuine observations and direct feedback.

---

## Where to Record Evidence

| Evidence | File |
|---|---|
| Fresh-clone & rollback rehearsal results | `docs/evidence/independent-rehearsal.md` |
| Pilot feedback (`P1`, `P2`, `P3`) | `docs/user-testing.md` |
| Overall checklist status updates | `docs/EVIDENCE_CHECKLIST.md` |

Leave all three items marked **`Pending`** until the actual teammate and participant results are pasted in.
