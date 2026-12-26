import type { PrismaClient } from "@prisma/client";
import type { ApprovedEndpoint } from "./config.js";
import type { HealthCheckResult } from "./check.js";

export type ServiceStatus = "Healthy" | "Unhealthy" | "Unknown";

export interface MonitoredServiceRecord {
  id: string;
  name: string;
  url: string;
  isEnabled: boolean;
  currentStatus: ServiceStatus;
  consecutiveFailures: number;
  lastCheckedAt: Date | null;
  lastHttpStatus: number | null;
  lastLatencyMs: number | null;
  lastError: string | null;
}

export interface MonitoringRepository {
  synchronizeApprovedServices(
    endpoints: readonly ApprovedEndpoint[]
  ): Promise<MonitoredServiceRecord[]>;
  listEnabledServices(): Promise<MonitoredServiceRecord[]>;
  recordCheck(serviceId: string, result: HealthCheckResult): Promise<void>;
}

export function createPrismaMonitoringRepository(
  prisma: PrismaClient
): MonitoringRepository {
  return {
    async synchronizeApprovedServices(endpoints) {
      const urls = endpoints.map(({ url }) => url);

      return prisma.$transaction(async (transaction) => {
        await transaction.monitoredService.updateMany({
          where: urls.length
            ? { isEnabled: true, url: { notIn: urls } }
            : { isEnabled: true },
          data: { isEnabled: false },
        });

        for (const endpoint of endpoints) {
          await transaction.monitoredService.upsert({
            where: { url: endpoint.url },
            create: {
              name: endpoint.name,
              url: endpoint.url,
              isEnabled: true,
            },
            update: {
              name: endpoint.name,
              isEnabled: true,
            },
          });
        }

        return transaction.monitoredService.findMany({
          where: { isEnabled: true },
          orderBy: { name: "asc" },
        });
      });
    },

    listEnabledServices() {
      return prisma.monitoredService.findMany({
        where: { isEnabled: true },
        orderBy: { name: "asc" },
      });
    },

    async recordCheck(serviceId, result) {
      await prisma.$transaction(async (transaction) => {
        const service = await transaction.monitoredService.findUnique({
          where: { id: serviceId },
          select: { consecutiveFailures: true },
        });
        if (!service) {
          throw new Error("Monitored service was not found.");
        }

        await transaction.healthCheck.create({
          data: {
            serviceId,
            checkedAt: result.checkedAt,
            status: result.status,
            httpStatus: result.httpStatus,
            latencyMs: result.latencyMs,
            errorMessage: result.errorMessage,
          },
        });

        await transaction.monitoredService.update({
          where: { id: serviceId },
          data: {
            currentStatus: result.status,
            consecutiveFailures:
              result.status === "Healthy" ? 0 : service.consecutiveFailures + 1,
            lastCheckedAt: result.checkedAt,
            lastHttpStatus: result.httpStatus,
            lastLatencyMs: result.latencyMs,
            lastError: result.errorMessage,
          },
        });
      });
    },
  };
}
