import { createServer } from "node:http";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApprovedEndpoints } from "../monitoring/config.js";
import { MonitoringEngine } from "../monitoring/engine.js";
import { createPrismaMonitoringRepository } from "../monitoring/repository.js";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;

function isDisposableDatabase(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname === "/releaseguard_auth_test" &&
      ["127.0.0.1", "localhost"].includes(parsed.hostname)
    );
  } catch {
    return false;
  }
}

async function waitFor(
  predicate: () => Promise<boolean>,
  description: string,
  timeoutMs = 45_000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${description}.`);
}

const describeWithDisposableDatabase = isDisposableDatabase(databaseUrl)
  ? describe
  : describe.skip;

describeWithDisposableDatabase("Monitoring persistence with disposable PostgreSQL", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = new PrismaClient({
      datasources: { db: { url: databaseUrl } },
    });
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.incident.deleteMany();
    await prisma.healthCheck.deleteMany();
    await prisma.monitoredService.deleteMany();
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  it("persists each actual check result and updates the service's latest status", async () => {
    const repository = createPrismaMonitoringRepository(prisma);
    const endpoint = getApprovedEndpoints(undefined)[0];
    const [service] = await repository.synchronizeApprovedServices([endpoint]);
    const checkedAt = new Date();

    await repository.recordCheck(service.id, {
      checkedAt,
      status: "Unhealthy",
      httpStatus: 503,
      latencyMs: 24,
      errorMessage: "HTTP 503",
    });

    const persistedCheck = await prisma.healthCheck.findFirst({
      where: { serviceId: service.id },
    });
    const persistedService = await prisma.monitoredService.findUnique({
      where: { id: service.id },
    });

    expect(persistedCheck).toMatchObject({
      serviceId: service.id,
      status: "Unhealthy",
      httpStatus: 503,
      latencyMs: 24,
      errorMessage: "HTTP 503",
    });
    expect(persistedService).toMatchObject({
      currentStatus: "Unhealthy",
      consecutiveFailures: 1,
      lastHttpStatus: 503,
      lastLatencyMs: 24,
      lastError: "HTTP 503",
    });
    expect(persistedService?.lastCheckedAt?.toISOString()).toBe(
      checkedAt.toISOString()
    );
  });

  it("opens one incident after three failures and resolves it on recovery while preserving history", async () => {
    const repository = createPrismaMonitoringRepository(prisma);
    const endpoint = getApprovedEndpoints(undefined)[0];
    const [service] = await repository.synchronizeApprovedServices([endpoint]);

    for (let failure = 1; failure <= 2; failure += 1) {
      await repository.recordCheck(service.id, {
        checkedAt: new Date(Date.now() + failure),
        status: "Unhealthy",
        httpStatus: 503,
        latencyMs: 20,
        errorMessage: "HTTP 503",
      });
    }

    expect(await prisma.incident.count({ where: { serviceId: service.id } })).toBe(0);
    await repository.recordCheck(service.id, {
      checkedAt: new Date(Date.now() + 3),
      status: "Unhealthy",
      httpStatus: 503,
      latencyMs: 20,
      errorMessage: "HTTP 503",
    });
    const activeIncidents = await prisma.incident.findMany({
      where: { serviceId: service.id, status: "ACTIVE" },
    });
    expect(activeIncidents).toHaveLength(1);
    expect(activeIncidents[0]).toMatchObject({
      failureCount: 3,
      triggerError: "HTTP 503",
    });

    await repository.recordCheck(service.id, {
      checkedAt: new Date(Date.now() + 4),
      status: "Unhealthy",
      httpStatus: 503,
      latencyMs: 20,
      errorMessage: "HTTP 503",
    });
    expect(await prisma.incident.count({ where: { serviceId: service.id } })).toBe(1);

    await repository.recordCheck(service.id, {
      checkedAt: new Date(Date.now() + 5),
      status: "Healthy",
      httpStatus: 200,
      latencyMs: 15,
      errorMessage: null,
    });

    const history = await prisma.incident.findMany({
      where: { serviceId: service.id },
    });
    const recoveredService = await prisma.monitoredService.findUnique({
      where: { id: service.id },
    });
    expect(history).toHaveLength(1);
    expect(history[0].status).toBe("RESOLVED");
    expect(history[0].closedAt).not.toBeNull();
    expect(recoveredService?.consecutiveFailures).toBe(0);

    for (let failure = 1; failure <= 3; failure += 1) {
      await repository.recordCheck(service.id, {
        checkedAt: new Date(Date.now() + 10 + failure),
        status: "Unhealthy",
        httpStatus: 503,
        latencyMs: 20,
        errorMessage: "HTTP 503",
      });
    }

    expect(await prisma.incident.count({ where: { serviceId: service.id } })).toBe(2);
    expect(
      await prisma.incident.count({
        where: { serviceId: service.id, status: "ACTIVE" },
      })
    ).toBe(1);
  });

  it("schedules real checks, opens one incident after three failures, and resolves it on recovery", async () => {
    let healthy = false;
    const server = createServer((_request, response) => {
      response.writeHead(healthy ? 200 : 503).end();
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("The controlled health service did not bind to a TCP port.");
    }

    const endpoint = {
      name: "controlled-health-service",
      url: `http://127.0.0.1:${address.port}/health`,
    };
    const repository = createPrismaMonitoringRepository(prisma);
    const engine = new MonitoringEngine(repository, [endpoint]);

    try {
      const monitoringStartedAt = Date.now();
      engine.start();

      await waitFor(
        async () =>
          (await prisma.healthCheck.count({
            where: { status: "Unhealthy" },
          })) >= 3,
        "three scheduled unhealthy checks"
      );

      const activeIncidents = await prisma.incident.findMany({
        where: { status: "ACTIVE" },
      });
      expect(activeIncidents).toHaveLength(1);
      expect(activeIncidents[0]).toMatchObject({
        failureCount: 3,
        triggerError: "HTTP 503",
      });
      expect(Date.now() - monitoringStartedAt).toBeLessThanOrEqual(35_000);

      healthy = true;
      await waitFor(
        async () =>
          (await prisma.incident.count({ where: { status: "RESOLVED" } })) === 1,
        "the scheduled recovery check to resolve the incident"
      );

      expect(await prisma.healthCheck.count()).toBe(4);
      expect(await prisma.incident.count()).toBe(1);
      expect(
        await prisma.incident.count({ where: { status: "ACTIVE" } })
      ).toBe(0);
      expect(
        await prisma.incident.count({ where: { status: "RESOLVED" } })
      ).toBe(1);
      expect(
        await prisma.monitoredService.findFirst({
          where: { url: endpoint.url },
        })
      ).toMatchObject({ currentStatus: "Healthy", consecutiveFailures: 0 });
    } finally {
      await engine.stop();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  }, 50_000);
});
