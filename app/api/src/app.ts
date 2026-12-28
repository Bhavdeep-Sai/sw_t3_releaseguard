import express, { type Express } from "express";
import type { DatabasePingFn } from "./db.js";
import {
  errorHandler,
  notFoundHandler,
  requestLogger,
} from "./middleware/errorHandler.js";
import type { AuthStore } from "./auth/store.js";
import { createAuthRouter } from "./routes/auth.js";
import { createHealthRouter } from "./routes/health.js";
import type { MonitoringRepository } from "./monitoring/repository.js";
import { createMonitoringRouter } from "./routes/monitoring.js";

export interface CreateAppOptions {
  pingDatabase: DatabasePingFn;
  readyTimeoutMs: number;
  authStore?: AuthStore | null;
  monitoringRepository?: MonitoringRepository | null;
  enableRequestLogging?: boolean;
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "100kb" }));

  if (options.enableRequestLogging !== false) {
    app.use(requestLogger);
  }

  app.use(
    "/api",
    createHealthRouter({
      pingDatabase: options.pingDatabase,
      readyTimeoutMs: options.readyTimeoutMs,
    })
  );
  app.use("/api/auth", createAuthRouter(options.authStore ?? null));
  app.use(
    "/api",
    createMonitoringRouter({
      repository: options.monitoringRepository ?? null,
      authStore: options.authStore ?? null,
    })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
