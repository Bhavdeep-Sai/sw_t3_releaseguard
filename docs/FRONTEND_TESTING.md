# Frontend Testing

## Local checks

Run from `app/frontend`:

```powershell
npm test
npm run lint
npm run build
npm run typecheck:e2e
```

## Browser tests against the real application

The Playwright suite uses the Docker/Nginx application and real authenticated
API responses. It does not replace monitoring data with browser mocks. Start
the stack from the repository root with `docker compose up -d --build --wait`,
then provide a dedicated test account in the current PowerShell session:

```powershell
$env:E2E_EMAIL = "the test account email"
$env:E2E_PASSWORD = "the test account password"
npm --prefix app\frontend run test:e2e
```

For controlled live status and incident lifecycle assertions, use only a
disposable local test stack and a dedicated account. The demo service's build
mode defaults to `healthy`; set `RELEASE_HEALTH_MODE` before rebuilding it to
produce genuine backend responses for both modes:

```powershell
# Healthy service status
$env:RELEASE_HEALTH_MODE = "healthy"
docker compose up -d --build demo-service
$env:E2E_REQUIRED_SERVICE_STATUS = "Healthy"
npm --prefix app\frontend run test:e2e -- --grep "logs in and renders live dashboard service states"

# Faulty service status and incident creation after repeated failed checks
$env:RELEASE_HEALTH_MODE = "faulty"
docker compose up -d --build demo-service
$env:E2E_REQUIRED_SERVICE_STATUS = "Unhealthy"
$env:E2E_REQUIRE_ACTIVE_INCIDENT = "true"
npm --prefix app\frontend run test:e2e -- --grep "logs in and renders live dashboard service states|renders live active incidents"

# Restore the service and require the backend to return the resolved incident
$env:RELEASE_HEALTH_MODE = "healthy"
docker compose up -d --build demo-service
$env:E2E_REQUIRED_SERVICE_STATUS = "Healthy"
$env:E2E_REQUIRE_ACTIVE_INCIDENT = "false"
$env:E2E_REQUIRE_RESOLVED_INCIDENT = "true"
npm --prefix app\frontend run test:e2e -- --grep "logs in and renders live dashboard service states|renders recovery details for live resolved incidents"
```

The `E2E_REQUIRED_SERVICE_STATUS`, `E2E_REQUIRE_ACTIVE_INCIDENT`, and
`E2E_REQUIRE_RESOLVED_INCIDENT` options turn expected live data into required
assertions rather than allowing an empty-state pass or skip. The monitoring
engine polls every 10 seconds and opens incidents after repeated failures, so
the controlled faulty run can take several poll cycles. The resolved run must
use the same test database so it can observe the incident created during the
faulty run. `Unknown` is supported by the dashboard and can be required with
`E2E_REQUIRED_SERVICE_STATUS=Unknown` only when the live backend genuinely
reports it; do not edit database records or substitute test fixtures to claim
this live state. Reset the mode to `healthy` after the exercise.

Optionally set `RELEASEGUARD_BASE_URL` when Nginx is not at
`http://127.0.0.1:8080`. From `app/frontend`, install Playwright's Chromium
once if it is missing with `npx playwright install chromium`.

The suite signs in, compares service status rows with the live `/api/status`
response, checks active and resolved incident details when the API returns
those records, and clears the test browser session to verify expiry handling.
It also verifies the dashboard's pending-refresh state, exercises an API
network failure followed by a retry against the live API, and checks that a
refresh renders the service and incident records returned by the backend.
Responsive checks cover both a 1280px desktop viewport and a 390px mobile
viewport.
The recovery assertion is skipped when there is no real resolved incident
available; it must not be reported as a successful recovery exercise in that
case. Use a dedicated test stack and perform a controlled faulty-to-healthy
service recovery before expecting the resolved-incident scenario.

The performance test performs 20 warm dashboard reloads, waits for service
content to render, reports the nearest-rank p95, and fails if that p95 exceeds
2,000 ms. This measures a browser-visible reload-to-content interval, not just
API response time.

## Verification record — 2026-12-30 (after syncing `origin/main` at `21b0ac2`)

- `npm test -- --reporter=default`: passed, 5 test files and 28 tests.
- `npm run lint`: passed.
- `npm run build`: passed; TypeScript check and Vite production build completed.
- `npm run typecheck:e2e`: passed.
- `npm run test:e2e`: six E2E scenarios discovered; all skipped because
  dedicated `E2E_EMAIL` and `E2E_PASSWORD` credentials were not set.
- The initial unit-test run failed because the fixture now renders the same
  service in the service table and its incident card. The assertion was
  corrected to account for both legitimate renderings; the complete unit suite
  then passed.
- A later run exposed a timing-sensitive expired-session test that asserted the
  route before the redirect effect completed. The test now waits for `/login`;
  the final complete unit suite passed.
- Added a dashboard loading-state test that holds the monitoring request open
  and verifies the loading message disappears when a valid response arrives.
- Docker/Nginx browser verification and live Healthy/Unhealthy/Unknown states:
  not run; the Docker CLI is unavailable in the current environment and the
  shared browser page is a Chrome error page. A request to
  `http://127.0.0.1:8080/` also failed to connect.
- Playwright live E2E and 20-run p95: not measured; a live stack and dedicated
  authenticated test account are required.
- Pilot evidence: see [user-testing.md](./user-testing.md). No participant
  feedback or timings are asserted here.

## Verification record — 2026-12-31

- `npm run lint`: passed.
- `npm test -- --reporter=default`: passed, 5 test files and 28 tests.
- `npm run build`: passed; TypeScript check and Vite production build completed.
- `npm run typecheck:e2e`: passed after the E2E additions.
- `npm run test:e2e`: discovered nine scenarios; all nine were skipped because
  dedicated `E2E_EMAIL` and `E2E_PASSWORD` credentials were unavailable. No
  browser assertions, including the new loading, API failure/retry, incident
  refresh, and desktop/mobile checks, have run against a live application.
- Docker/Nginx verification: blocked because the `docker` command is not
  installed in this environment, `secrets/postgres_password.txt` is absent,
  and `http://127.0.0.1:8080/` refused the connection.
- Live Healthy/Unhealthy/Unknown states, live incident creation and recovery,
  and actual rendered p95: not verified. No live backend responses were
  available in this environment; the E2E suite does not fabricate health
  states to claim those checks. `docker-compose.yml` now lets a dedicated
  local test stack select the demo service build mode; the controlled live
  procedure above was documented but not run here.
- User pilot and participant feedback: see [user-testing.md](./user-testing.md).
  No participant notes or consented feedback were supplied for this log.
