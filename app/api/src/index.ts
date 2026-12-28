import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { disconnectDatabase, getPrismaClient } from "./db.js";
import { createMonitoringEngine } from "./monitoring/engine.js";
import { createPrismaMonitoringRepository } from "./monitoring/repository.js";

const config = loadConfig();

const prisma = config.databaseUrl
  ? getPrismaClient(config.databaseUrl)
  : null;
const monitoringRepository = prisma
  ? createPrismaMonitoringRepository(prisma)
  : null;

const pingDatabase = async (): Promise<void> => {
  if (!prisma) {
    throw new Error("Database configuration is missing");
  }
  await prisma.$queryRaw`SELECT 1`;
};

const app = createApp({
  pingDatabase,
  readyTimeoutMs: config.readyTimeoutMs,
  authStore: prisma,
  monitoringRepository,
});
const monitoringEngine =
  monitoringRepository
    ? createMonitoringEngine(monitoringRepository, config.monitorAllowlist)
    : null;

const server = app.listen(config.port, "0.0.0.0", () => {
  monitoringEngine?.start();
  console.log(
    JSON.stringify({
      level: "info",
      service: "releaseguard-api",
      event: "server_started",
      port: config.port,
      nodeEnv: config.nodeEnv,
      databaseConfigured: Boolean(config.databaseUrl),
      timestamp: new Date().toISOString(),
    })
  );
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log(
    JSON.stringify({
      level: "info",
      service: "releaseguard-api",
      event: "shutdown_initiated",
      signal,
      timestamp: new Date().toISOString(),
    })
  );

  const shutdownTimeout = setTimeout(() => {
    process.exit(1);
  }, 5000);
  shutdownTimeout.unref();

  try {
    await monitoringEngine?.stop();
  } catch {
    console.error(
      JSON.stringify({
        level: "error",
        service: "releaseguard-api",
        event: "monitoring_shutdown_failed",
        timestamp: new Date().toISOString(),
      })
    );
  }
  server.close(async () => {
    try {
      await disconnectDatabase();
      clearTimeout(shutdownTimeout);
      console.log(
        JSON.stringify({
          level: "info",
          service: "releaseguard-api",
          event: "shutdown_complete",
          timestamp: new Date().toISOString(),
        })
      );
      process.exit(0);
    } catch {
      process.exit(1);
    }
  });
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
