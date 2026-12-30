import { expect, test, type Page } from "@playwright/test";
import type { MonitoringStatus } from "../src/monitoring/monitoringApi";

const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;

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

test.beforeEach(async ({ page }) => {
  test.skip(
    !email || !password,
    "Set E2E_EMAIL and E2E_PASSWORD to a dedicated ReleaseGuard test account."
  );

  await page.goto("/login");
  await page.getByLabel("Email address").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await Promise.all([
    page.waitForURL((url) => url.pathname === "/"),
    page.getByRole("button", { name: "Sign in" }).click(),
  ]);
  await expect(
    page.getByRole("heading", { name: "Service health" })
  ).toBeVisible();
});

test("logs in and renders live dashboard service states", async ({ page }) => {
  const status = await fetchRealStatus(page);
  expect(
    status.services.length,
    "The live API should return monitored services"
  ).toBeGreaterThan(0);

  for (const service of status.services) {
    const row = page.getByRole("row").filter({ hasText: service.name });
    await expect(row).toContainText(service.currentStatus);
  }
});

test("renders live active incidents", async ({ page }) => {
  const status = await fetchRealStatus(page);

  if (status.incidents.active.length === 0) {
    await expect(page.getByText("No active incidents")).toBeVisible();
  }
  for (const incident of status.incidents.active) {
    const service = status.services.find(({ id }) => id === incident.serviceId);
    const card = page.locator("article").filter({
      hasText: service?.name ?? incident.serviceId,
    });
    await expect(card).toContainText("ACTIVE");
    await expect(card).toContainText("Not recovered");
  }
});

test("renders recovery details for live resolved incidents", async ({
  page,
}) => {
  const status = await fetchRealStatus(page);
  test.skip(
    status.incidents.recentlyResolved.length === 0,
    "The live API has no recently resolved incident to verify recovery details."
  );
  for (const incident of status.incidents.recentlyResolved) {
    const service = status.services.find(({ id }) => id === incident.serviceId);
    const card = page.locator("article").filter({
      hasText: service?.name ?? incident.serviceId,
    });
    await expect(card).toContainText("RESOLVED");
    await expect(card).toContainText("Recovered");
  }
});

test("fits the dashboard within a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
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