import { Router, type RequestHandler } from "express";
import type { AuthStore } from "../auth/store.js";
import { createAuthenticationMiddleware } from "../middleware/authenticate.js";
import {
  MONITOR_INTERVAL_MS,
  MONITOR_TIMEOUT_MS,
} from "../monitoring/engine.js";
import type {
  IncidentRecord,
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

function formatIncident(incident: IncidentRecord) {
  return {
    id: incident.id,
    serviceId: incident.serviceId,
    status: incident.status,
    openedAt: incident.openedAt.toISOString(),
    closedAt: incident.closedAt?.toISOString() ?? null,
    failureCount: incident.failureCount,
    triggerError: incident.triggerError,
  };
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

    void Promise.all([
      options.repository.listEnabledServices(),
      options.repository.listIncidents({ status: "ACTIVE" }),
      options.repository.listIncidents({ status: "RESOLVED", limit: 20 }),
    ])
      .then(([services, activeIncidents, recentlyResolved]) => {
        const now = Date.now();
        const activeByService = new Map(
          activeIncidents.map((incident) => [
            incident.serviceId,
            formatIncident(incident),
          ])
        );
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
          activeIncident: activeByService.get(service.id) ?? null,
        }));
        const formattedActiveIncidents = activeIncidents.map(formatIncident);
        const formattedRecentlyResolved = recentlyResolved.map(formatIncident);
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
          activeIncidents: formattedActiveIncidents.length,
        };

        res.status(200).json({
          generatedAt: new Date(now).toISOString(),
          pollIntervalSeconds: MONITOR_INTERVAL_MS / 1000,
          timeoutMs: MONITOR_TIMEOUT_MS,
          summary,
          services: responseServices,
          incidents: {
            active: formattedActiveIncidents,
            recentlyResolved: formattedRecentlyResolved,
          },
        });
      })
      .catch(next);
  };

  const getIncidents: RequestHandler = (req, res, next) => {
    if (!options.repository) {
      unavailable(res);
      return;
    }

    const requestedStatus = req.query.status;
    if (
      requestedStatus !== undefined &&
      requestedStatus !== "ACTIVE" &&
      requestedStatus !== "RESOLVED"
    ) {
      res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Incident status must be ACTIVE or RESOLVED.",
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    const status =
      requestedStatus === "ACTIVE" || requestedStatus === "RESOLVED"
        ? requestedStatus
        : undefined;
    void options.repository
      .listIncidents({ status, limit: 100 })
      .then((incidents) => {
        res.status(200).json({ incidents: incidents.map(formatIncident) });
      })
      .catch(next);
  };

  if (authentication) {
    router.get("/status", authentication, getStatus);
    router.get("/incidents", authentication, getIncidents);
  } else {
    router.get("/status", getStatus);
    router.get("/incidents", getIncidents);
  }

  return router;
}
