import { expect, test, type Cookie, type Page } from "@playwright/test";
import type { MonitoringStatus } from "../src/monitoring/monitoringApi";

const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const requiredServiceStatus = process.env.E2E_REQUIRED_SERVICE_STATUS;
const requireActiveIncident = process.env.E2E_REQUIRE_ACTIVE_INCIDENT === "true";
const requireResolvedIncident =
  process.env.E2E_REQUIRE_RESOLVED_INCIDENT === "true";

let authCookies: Cookie[] = [];

async function fetchRealStatus(page: Page): Promise<MonitoringStatus> {
  const response = await page.request.get("/api/status");
  expect(
    response.ok(),
    "GET /api/status should succeed for the signed-in user"
  ).toBeTruthy();
  const payload: unknown = await response.json();
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("data" in payload) ||
    typeof payload.data !== "object" ||
    payload.data === null
  ) {
    return payload as MonitoringStatus;
  }
  return payload.data as MonitoringStatus;
}

test.beforeAll(async ({ browser }) => {
  if (!email || !password) {
    return;
  }

  // Sign in once via the real login UI to stay within the API's 10-per-15m
  // login rate limit while still exercising the full browser authentication flow.
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto("/login");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await Promise.all([
      page.waitForURL((url) => url.pathname === "/"),
      page.getByRole("button", { name: "Sign in" }).click(),
    ]);
    await expect(
      page.getByRole("heading", { name: "Service health" })
    ).toBeVisible();
    authCookies = await context.cookies();
  } finally {
    await context.close();
  }
});

test.beforeEach(async ({ context, page }) => {
  test.skip(
    !email || !password,
    "Set E2E_EMAIL and E2E_PASSWORD to a dedicated ReleaseGuard test account."
  );

  await context.addCookies(authCookies);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Service health" })
  ).toBeVisible();
});

test("logs in and renders live dashboard service states", async ({ page }) => {
  let status = await fetchRealStatus(page);
  expect(
    status.services.length,
    "The live API should return monitored services"
  ).toBeGreaterThan(0);

  if (requiredServiceStatus) {
    await expect
      .poll(
        async () =>
          (await fetchRealStatus(page)).services.some(
            (service) => service.currentStatus === requiredServiceStatus
          ),
        { timeout: 60_000 }
      )
      .toBeTruthy();
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByRole("button", { name: "Refresh" })).toBeEnabled();
    status = await fetchRealStatus(page);
  }

  for (const service of status.services) {
    const row = page.getByRole("row").filter({ hasText: service.name });
    await expect(row).toContainText(service.currentStatus);
  }

  if (requiredServiceStatus) {
    expect(
      status.services.some(
        (service) => service.currentStatus === requiredServiceStatus
      ),
      `The live API should include a ${requiredServiceStatus} service`
    ).toBeTruthy();
  }
});

test("keeps the dashboard loading indicator visible during a live refresh", async ({
  page,
}) => {
  let releaseRequest!: () => void;
  let routeDone!: () => void;
  const requestGate = new Promise<void>((resolve) => {
    releaseRequest = resolve;
  });
  const routeFinished = new Promise<void>((resolve) => {
    routeDone = resolve;
  });
  const statusHandler = async (route: import("@playwright/test").Route) => {
    await requestGate;
    try {
      await route.continue();
    } catch {
      // Ignore if test context closed before continuation.
    } finally {
      routeDone();
    }
  };
  await page.route("**/api/status", statusHandler);

  try {
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(
      page.getByRole("button", { name: "Refreshing..." })
    ).toBeDisabled();
    await expect(
      page.getByRole("heading", { name: "Service health" })
    ).toBeVisible();
  } finally {
    releaseRequest();
    await routeFinished;
    await page.unroute("**/api/status", statusHandler);
  }

  await expect(page.getByRole("button", { name: "Refresh" })).toBeEnabled();
});

test("shows a monitoring API failure and recovers using the live API", async ({
  page,
}) => {
  await page.route("**/api/status", (route) => route.abort());
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText("Live status could not be verified")).toBeVisible();
  await expect(
    page.getByText("Could not connect to the monitoring API.")
  ).toBeVisible();

  await page.unroute("**/api/status");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Live status could not be verified")).toBeHidden();
  await expect(
    page.getByRole("heading", { name: "Service health" })
  ).toBeVisible();
  await fetchRealStatus(page);
});

test("refreshes service and incident details from the live response", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByRole("button", { name: "Refresh" })).toBeEnabled();

  const status = await fetchRealStatus(page);
  for (const service of status.services) {
    const row = page.getByRole("row").filter({ hasText: service.name });
    await expect(row).toContainText(service.currentStatus);
  }

  for (const incident of status.incidents.active) {
    const service = status.services.find(({ id }) => id === incident.serviceId);
    const card = page
      .locator("article")
      .filter({ hasText: service?.name ?? incident.serviceId })
      .filter({ hasText: new Date(incident.openedAt).toLocaleString() });
    await expect(card).toContainText("ACTIVE");
    await expect(card).toContainText("Not recovered");
  }

  for (const incident of status.incidents.recentlyResolved) {
    const service = status.services.find(({ id }) => id === incident.serviceId);
    const card = page
      .locator("article")
      .filter({ hasText: service?.name ?? incident.serviceId })
      .filter({ hasText: new Date(incident.openedAt).toLocaleString() });
    await expect(card).toContainText("RESOLVED");
    expect(
      incident.closedAt,
      "Resolved incidents should include recovery time"
    ).not.toBeNull();
    await expect(card.locator("dd").nth(1)).toHaveText(
      new Date(incident.closedAt!).toLocaleString()
    );
  }
});

test("renders live active incidents", async ({ page }) => {
  let status = await fetchRealStatus(page);
  if (requireActiveIncident) {
    await expect
      .poll(
        async () => (await fetchRealStatus(page)).incidents.active.length > 0,
        { timeout: 60_000 }
      )
      .toBeTruthy();
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByRole("button", { name: "Refresh" })).toBeEnabled();
    status = await fetchRealStatus(page);
  }

  if (status.incidents.active.length === 0) {
    expect(requireActiveIncident, "A controlled failure should open an incident").toBeFalsy();
    if (status.incidents.recentlyResolved.length === 0) {
      await expect(page.getByText("No active incidents")).toBeVisible();
    } else {
      await expect(page.getByRole("article", { name: "Active incidents: 0" })).toBeVisible();
    }
  }
  for (const incident of status.incidents.active) {
    const service = status.services.find(({ id }) => id === incident.serviceId);
    const card = page
      .locator("article")
      .filter({ hasText: service?.name ?? incident.serviceId })
      .filter({ hasText: new Date(incident.openedAt).toLocaleString() });
    await expect(card).toContainText("ACTIVE");
    await expect(card).toContainText("Not recovered");
  }
});

test("renders recovery details for live resolved incidents", async ({
  page,
}) => {
  let status = await fetchRealStatus(page);
  if (requireResolvedIncident) {
    await expect
      .poll(
        async () =>
          (await fetchRealStatus(page)).incidents.recentlyResolved.length > 0,
        { timeout: 60_000 }
      )
      .toBeTruthy();
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByRole("button", { name: "Refresh" })).toBeEnabled();
    status = await fetchRealStatus(page);
  }
  test.skip(
    !requireResolvedIncident && status.incidents.recentlyResolved.length === 0,
    "The live API has no recently resolved incident to verify recovery details."
  );
  for (const incident of status.incidents.recentlyResolved) {
    const service = status.services.find(({ id }) => id === incident.serviceId);
    const card = page
      .locator("article")
      .filter({ hasText: service?.name ?? incident.serviceId })
      .filter({ hasText: new Date(incident.openedAt).toLocaleString() });
    await expect(card).toContainText("RESOLVED");
    expect(
      incident.closedAt,
      "Resolved incidents should include recovery time"
    ).not.toBeNull();
    await expect(card.locator("dd").nth(1)).toHaveText(
      new Date(incident.closedAt!).toLocaleString()
    );
  }
});

test("fits the dashboard within desktop and mobile viewports", async ({
  page,
}) => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(
      page.getByRole("heading", { name: "Service health" })
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Refresh" })).toBeVisible();

    const horizontalOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth
    );
    expect(horizontalOverflow).toBeLessThanOrEqual(1);
  }
});

test("returns to sign-in when the live monitoring session expires", async ({
  context,
  page,
}) => {
  await expect(page.getByRole("button", { name: "Refresh" })).toBeEnabled();
  await context.clearCookies();
  await page.getByRole("button", { name: "Refresh" }).click();

  await expect(
    page.getByRole("heading", { name: "Sign in to your account" })
  ).toBeVisible();
  await expect(
    page.getByText("Your session expired. Please sign in again.")
  ).toBeVisible();
});

test("keeps warm dashboard rendering p95 within two seconds over 20 runs", async ({
  page,
}) => {
  const durations: number[] = [];

  for (let run = 0; run < 20; run += 1) {
    const startedAt = performance.now();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Service health" })
    ).toBeVisible();
    await expect(
      page.getByRole("table").or(page.getByText("No monitored services"))
    ).toBeVisible();
    durations.push(performance.now() - startedAt);
  }

  const sorted = [...durations].sort((a, b) => a - b);
  const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1];
  console.log(
    `Warm dashboard render p95 over ${durations.length} runs: ${p95.toFixed(1)} ms`
  );
  expect(p95).toBeLessThanOrEqual(2000);
});