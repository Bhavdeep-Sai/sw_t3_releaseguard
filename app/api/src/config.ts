import fs from "node:fs";
import { getApprovedEndpoints } from "./monitoring/config.js";

export interface AppConfig {
  nodeEnv: string;
  port: number;
  readyTimeoutMs: number;
  databaseUrl: string | undefined;
  monitorAllowlist: ReturnType<typeof getApprovedEndpoints>;
}

function readSecretFile(filePath: string): string | undefined {
  try {
    return fs.readFileSync(filePath, "utf8").trim();
  } catch {
    return undefined;
  }
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

/**
 * Builds the PostgreSQL connection URL from either DATABASE_URL or
 * service-scoped POSTGRES_* environment variables with POSTGRES_PASSWORD_FILE.
 * Never logs or prints credential values.
 */
function resolveDatabaseUrl(): string | undefined {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0) {
    return process.env.DATABASE_URL.trim();
  }

  const host = process.env.POSTGRES_HOST ?? "postgres";
  const port = process.env.POSTGRES_PORT ?? "5432";
  const dbName = process.env.POSTGRES_DB;
  const user = process.env.POSTGRES_USER;
  const passwordFile = process.env.POSTGRES_PASSWORD_FILE;
  const password = passwordFile
    ? readSecretFile(passwordFile)
    : process.env.POSTGRES_PASSWORD;

  if (!dbName || !user || !password) {
    return undefined;
  }

  const encodedUser = encodeURIComponent(user);
  const encodedPassword = encodeURIComponent(password);
  const encodedDb = encodeURIComponent(dbName);
  return `postgresql://${encodedUser}:${encodedPassword}@${host}:${port}/${encodedDb}?schema=public`;
}

export function loadConfig(): AppConfig {
  return {
    nodeEnv: process.env.NODE_ENV ?? "production",
    port: parsePositiveInt(process.env.PORT, 3000),
    readyTimeoutMs: parsePositiveInt(process.env.READY_TIMEOUT_MS, 2000),
    databaseUrl: resolveDatabaseUrl(),
    monitorAllowlist: getApprovedEndpoints(process.env.MONITOR_ALLOWLIST),
  };
}
