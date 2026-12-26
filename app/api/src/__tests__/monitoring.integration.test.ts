import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApprovedEndpoints } from "../monitoring/config.js";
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
});
