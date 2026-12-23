import { PrismaClient } from "@prisma/client";

export type DatabasePingFn = () => Promise<void>;

let prismaInstance: PrismaClient | null = null;

export function getPrismaClient(databaseUrl?: string): PrismaClient {
  if (!prismaInstance) {
    prismaInstance = new PrismaClient(
      databaseUrl ? { datasources: { db: { url: databaseUrl } } } : undefined
    );
  }
  return prismaInstance;
}

export async function disconnectDatabase(): Promise<void> {
  if (prismaInstance) {
    await prismaInstance.$disconnect();
    prismaInstance = null;
  }
}

/**
 * Executes a real PostgreSQL readiness query (`SELECT 1`) with a bounded timeout.
 * Returns true if the query succeeds within timeoutMs; throws otherwise.
 * Error details are sanitized by callers so credentials are never exposed.
 */
export async function checkDatabaseReadiness(
  pingFn: DatabasePingFn,
  timeoutMs: number
): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("Database readiness check timed out"));
    }, timeoutMs);
  });

  try {
    await Promise.race([pingFn(), timeoutPromise]);
    return true;
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}
