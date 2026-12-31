# ReleaseGuard — Live Playwright E2E Verification Results (Phase 4)

> **Status:** **9 passed, 0 failed, 0 skipped** (`5.3s`)  
> **Date:** 2026-12-31  
> **Branch:** `feat/releaseguard-final-completion` (local)  
> **Stack:** 5-service Docker Compose behind Nginx (`http://127.0.0.1:8080`)  
> **Browser:** Playwright Chromium `161.0.8219.4` (headless)  
> **Suite:** `app/frontend/e2e/monitoring.spec.ts`

---

## Full 9-Scenario Playwright Suite Results (Recovered Stack)

Environment flags:
- `RELEASEGUARD_BASE_URL=http://127.0.0.1:8080`
- `E2E_REQUIRED_SERVICE_STATUS=Healthy`
- `E2E_REQUIRE_ACTIVE_INCIDENT=false`
- `E2E_REQUIRE_RESOLVED_INCIDENT=true`
- Dedicated disposable test account via session env (`E2E_EMAIL`, `E2E_PASSWORD`; never hardcoded, committed, or printed)

| # | Scenario | Result | Duration |
|---:|---|---|---:|
| 1 | `logs in and renders live dashboard service states` | **PASS** | `301ms` |
| 2 | `keeps the dashboard loading indicator visible during a live refresh` | **PASS** | `279ms` |
| 3 | `shows a monitoring API failure and recovers using the live API` | **PASS** | `382ms` |
| 4 | `refreshes service and incident details from the live response` | **PASS** | `314ms` |
| 5 | `renders live active incidents` | **PASS** | `238ms` |
| 6 | `renders recovery details for live resolved incidents` | **PASS** | `315ms` |
| 7 | `fits the dashboard within desktop and mobile viewports` | **PASS** | `185ms` |
| 8 | `returns to sign-in when the live monitoring session expires` | **PASS** | `296ms` |
| 9 | `keeps warm dashboard rendering p95 within two seconds over 20 runs` | **PASS** (`p95 = 65.8 ms`) | `1.3s` |

**Total:** **9 passed, 0 failed, 0 skipped** (`5.3s`, exit code `0`).

---

## Controlled Live Monitoring Lifecycle Verification

| Step | Action | Observed Result |
|---:|---|---|
| 1 | Start stack with `releaseguard-demo:good-v1` (`1.0.0`) | All 5 services `healthy`; `/api/health` `200`; `/api/ready` `200` (`connected`); `users=11, health_checks=123, incidents=2`. |
| 2 | Capture auth & healthy dashboard screenshots | Saved `docs/images/login.png`, `register.png`, `dashboard-healthy.png` (`Healthy: 1, Unhealthy: 0, Active incidents: 0`). |
| 3 | Run 20-run warm dashboard benchmark | `min=80.70ms, median=85.33ms, p95=107.63ms, max=126.31ms` (see [performance-results.md](./performance-results.md)). |
| 4 | Deploy faulty release `releaseguard-demo:bad-v1` (`1.1.0-faulty`) | `/live=200`, `/health=503`, `/version=1.1.0-faulty`. |
| 5 | Run Playwright unhealthy + active incident checks | **2 passed (14.3s):** `logs in and renders live dashboard service states` and `renders live active incidents`. Captured `docs/images/dashboard-incident.png` (`Unhealthy: 1, Active incidents: 1, HTTP 503, ACTIVE`). |
| 6 | Restore known-good release via `scripts/rollback.sh --target demo-good-v1 --timeout 120` | **PASS** (`exit 0`, restored `1.0.0` in **12s** < `120s` target). |
| 7 | Run full 9-scenario Playwright suite with `E2E_REQUIRE_RESOLVED_INCIDENT=true` | **9 passed, 0 failed, 0 skipped (5.3s)**. Captured `docs/images/dashboard-recovered.png` and `docs/images/incident-history.png`. |
| 8 | Verify restored endpoints & PostgreSQL integrity | `/live=200`, `/health=200`, `/version=1.0.0`; `POST_DB: users=11, health_checks=131, incidents=3` (all pre-existing data preserved). |
| 9 | Run `scripts/healthcheck.sh` & `scripts/auth-smoke-test.sh` | Both passed (`exit 0`; 17/17 auth smoke assertions). |

---

## Genuine Issues Found & Fixed in `app/frontend/e2e/monitoring.spec.ts`

1. **Strict-mode selector collision:** `getByLabel("Password")` matched both the `<input>` and the `"Show password"` toggle button. Fixed with `getByLabel("Password", { exact: true })`.
2. **Auth rate-limit collision (`HTTP 429`):** Logging in inside `beforeEach` sent 9 logins per run, exceeding the API's `10-per-15m` login rate limiter when combined with lifecycle checks. Fixed by signing in once via the real `/login` UI inside `test.beforeAll` and reusing the authenticated cookies per test context (rate limiter left untouched).
3. **Route cleanup race:** `page.unroute("**/api/status")` raced with the paused `route.continue()` call in test #2. Fixed by awaiting route completion before unrouting.
4. **Stale-refresh alert text & empty-active-incident assertion:** Updated test #3 to match the actual stale-data refresh alert (`"Live status could not be verified"`) and test #5 to assert `"Active incidents: 0"` when resolved incidents exist (while still asserting `"No active incidents"` when both lists are empty).

---

## Captured Screenshots

- [login.png](../images/login.png)
- [register.png](../images/register.png)
- [dashboard-healthy.png](../images/dashboard-healthy.png)
- [dashboard-incident.png](../images/dashboard-incident.png)
- [dashboard-recovered.png](../images/dashboard-recovered.png)
- [incident-history.png](../images/incident-history.png)
