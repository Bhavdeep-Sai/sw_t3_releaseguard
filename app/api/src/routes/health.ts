import { Router } from "express";
import { checkDatabaseReadiness, type DatabasePingFn } from "../db.js";

export interface HealthRouterOptions {
  pingDatabase: DatabasePingFn;
  readyTimeoutMs: number;
}

export function createHealthRouter(options: HealthRouterOptions): Router {
  const router = Router();

  // Liveness endpoint: returns HTTP 200 whenever the Express process is alive.
  router.get("/health", (_req, res) => {
    res.status(200).json({
      status: "healthy",
      service: "releaseguard-api",
      timestamp: new Date().toISOString(),
    });
  });

  // Readiness endpoint: executes SELECT 1 against PostgreSQL with a bounded timeout.
  // Never leaks database credentials, host strings, or raw driver stack traces.
  router.get("/ready", async (_req, res) => {
    try {
      await checkDatabaseReadiness(options.pingDatabase, options.readyTimeoutMs);
      res.status(200).json({
        status: "ready",
        service: "releaseguard-api",
        database: "connected",
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      const reason =
        err instanceof Error && err.message.includes("timed out")
          ? "timeout"
          : "connection_failed";

      console.warn(
        JSON.stringify({
          level: "warn",
          service: "releaseguard-api",
          event: "readiness_check_failed",
          reason,
          timestamp: new Date().toISOString(),
        })
      );

      res.status(503).json({
        status: "not_ready",
        service: "releaseguard-api",
        database: "disconnected",
        timestamp: new Date().toISOString(),
      });
    }
  });

  return router;
}
