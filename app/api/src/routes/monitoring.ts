import { Router, type RequestHandler } from "express";
import type { AuthStore } from "../auth/store.js";
import { createAuthenticationMiddleware } from "../middleware/authenticate.js";
import {
  MONITOR_INTERVAL_MS,
  MONITOR_TIMEOUT_MS,
} from "../monitoring/engine.js";
import type {
  MonitoringRepository,
  MonitoredServiceRecord,
  ServiceStatus,
} from "../monitoring/repository.js";

const STALE_AFTER_MS = 30_000;

function statusAtTime(
  service: MonitoredServiceRecord,
  now: number
): ServiceStatus {
  if (
    !service.lastCheckedAt ||
    now - service.lastCheckedAt.getTime() > STALE_AFTER_MS
  ) {
    return "Unknown";
  }
  return service.currentStatus;
}

function unavailable(res: Parameters<RequestHandler>[1]): void {
  res.status(503).json({
    error: {
      code: "MONITORING_UNAVAILABLE",
      message: "Monitoring data is temporarily unavailable.",
    },
    timestamp: new Date().toISOString(),
  });
}

export function createMonitoringRouter(options: {
  repository: MonitoringRepository | null;
  authStore: AuthStore | null;
}) {
  const router = Router();
  const authentication = options.authStore
    ? createAuthenticationMiddleware(options.authStore)
    : null;

  const getStatus: RequestHandler = (_req, res, next) => {
    if (!options.repository) {
      unavailable(res);
      return;
    }

    void options.repository
      .listEnabledServices()
      .then((services) => {
        const now = Date.now();
        const responseServices = services.map((service) => ({
          id: service.id,
          name: service.name,
          url: service.url,
          currentStatus: statusAtTime(service, now),
          consecutiveFailures: service.consecutiveFailures,
          lastCheckedAt: service.lastCheckedAt?.toISOString() ?? null,
          lastHttpStatus: service.lastHttpStatus,
          lastLatencyMs: service.lastLatencyMs,
          lastError: service.lastError,
          activeIncident: null,
        }));
        const summary = {
          totalServices: responseServices.length,
          healthyServices: responseServices.filter(
            (service) => service.currentStatus === "Healthy"
          ).length,
          unhealthyServices: responseServices.filter(
            (service) => service.currentStatus === "Unhealthy"
          ).length,
          unknownServices: responseServices.filter(
            (service) => service.currentStatus === "Unknown"
          ).length,
        };

        res.status(200).json({
          generatedAt: new Date(now).toISOString(),
          pollIntervalSeconds: MONITOR_INTERVAL_MS / 1000,
          timeoutMs: MONITOR_TIMEOUT_MS,
          summary,
          services: responseServices,
          incidents: { active: [], recentlyResolved: [] },
        });
      })
      .catch(next);
  };

  if (authentication) {
    router.get("/status", authentication, getStatus);
  } else {
    router.get("/status", getStatus);
  }

  return router;
}
