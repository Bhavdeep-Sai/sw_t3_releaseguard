import type { PrismaClient } from "@prisma/client";
import type { ApprovedEndpoint } from "./config.js";
import type { HealthCheckResult } from "./check.js";

export type ServiceStatus = "Healthy" | "Unhealthy" | "Unknown";
export type IncidentStatus = "ACTIVE" | "RESOLVED";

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

export interface IncidentRecord {
  id: string;
  serviceId: string;
  status: IncidentStatus;
  openedAt: Date;
  closedAt: Date | null;
  failureCount: number;
  triggerError: string | null;
}

export interface HealthCheckRecord {
  id: string;
  checkedAt: Date;
  status: ServiceStatus;
  httpStatus: number | null;
  latencyMs: number;
  errorMessage: string | null;
}

export interface MonitoringRepository {
  synchronizeApprovedServices(
    endpoints: readonly ApprovedEndpoint[]
  ): Promise<MonitoredServiceRecord[]>;
  listEnabledServices(): Promise<MonitoredServiceRecord[]>;
  listServiceChecks(
    serviceId: string,
    limit: number
  ): Promise<HealthCheckRecord[] | null>;
  listIncidents(options?: {
    status?: IncidentStatus;
    limit?: number;
  }): Promise<IncidentRecord[]>;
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

    async listServiceChecks(serviceId, limit) {
      const service = await prisma.monitoredService.findFirst({
        where: { id: serviceId, isEnabled: true },
        select: { id: true },
      });
      if (!service) return null;

      return prisma.healthCheck.findMany({
        where: { serviceId },
        orderBy: { checkedAt: "desc" },
        take: limit,
        select: {
          id: true,
          checkedAt: true,
          status: true,
          httpStatus: true,
          latencyMs: true,
          errorMessage: true,
        },
      });
    },

    listIncidents(options = {}) {
      return prisma.incident.findMany({
        where: options.status ? { status: options.status } : undefined,
        orderBy: { openedAt: "desc" },
        take: options.limit ?? 100,
      });
    },

    async recordCheck(serviceId, result) {
      await prisma.$transaction(async (transaction) => {
        await transaction.$queryRaw`
          SELECT "id" FROM "monitored_services" WHERE "id" = ${serviceId} FOR UPDATE
        `;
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

        const activeIncident = await transaction.incident.findFirst({
          where: { serviceId, status: "ACTIVE" },
        });
        const consecutiveFailures =
          result.status === "Healthy" ? 0 : service.consecutiveFailures + 1;

        if (result.status === "Healthy") {
          if (activeIncident) {
            await transaction.incident.update({
              where: { id: activeIncident.id },
              data: { status: "RESOLVED", closedAt: result.checkedAt },
            });
          }
        } else if (consecutiveFailures >= 3) {
          if (activeIncident) {
            await transaction.incident.update({
              where: { id: activeIncident.id },
              data: { failureCount: consecutiveFailures },
            });
          } else {
            await transaction.incident.create({
              data: {
                serviceId,
                openedAt: result.checkedAt,
                failureCount: consecutiveFailures,
                triggerError: result.errorMessage,
              },
            });
          }
        }

        await transaction.monitoredService.update({
          where: { id: serviceId },
          data: {
            currentStatus: result.status,
            consecutiveFailures,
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
