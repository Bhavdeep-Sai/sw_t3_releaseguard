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

Optionally set `RELEASEGUARD_BASE_URL` when Nginx is not at
`http://127.0.0.1:8080`. From `app/frontend`, install Playwright's Chromium
once if it is missing with `npx playwright install chromium`.

The suite signs in, compares service status rows with the live `/api/status`
response, checks active and resolved incident details when the API returns
those records, and clears the test browser session to verify expiry handling.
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
