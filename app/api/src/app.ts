import express, { type Express } from "express";
import type { DatabasePingFn } from "./db.js";
import {
  errorHandler,
  notFoundHandler,
  requestLogger,
} from "./middleware/errorHandler.js";
import { createHealthRouter } from "./routes/health.js";

export interface CreateAppOptions {
  pingDatabase: DatabasePingFn;
  readyTimeoutMs: number;
  enableRequestLogging?: boolean;
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();

  app.disable("x-powered-by");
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

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
