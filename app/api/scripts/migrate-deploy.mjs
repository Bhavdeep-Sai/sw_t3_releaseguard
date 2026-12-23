import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

function resolveDatabaseUrl() {
  if (process.env.DATABASE_URL?.trim()) {
    return process.env.DATABASE_URL.trim();
  }

  const database = process.env.POSTGRES_DB;
  const user = process.env.POSTGRES_USER;
  const host = process.env.POSTGRES_HOST ?? "postgres";
  const port = process.env.POSTGRES_PORT ?? "5432";
  const passwordFile = process.env.POSTGRES_PASSWORD_FILE;
  const password = passwordFile
    ? readFileSync(passwordFile, "utf8").trim()
    : process.env.POSTGRES_PASSWORD;

  if (!database || !user || !password) {
    throw new Error("Database migration requires PostgreSQL connection settings.");
  }

  const url = new URL(
    `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(database)}`
  );
  url.searchParams.set("schema", "public");
  return url.toString();
}

const databaseUrl = resolveDatabaseUrl();
const prismaCli = fileURLToPath(
  new URL("../node_modules/prisma/build/index.js", import.meta.url)
);
const result = spawnSync(
  process.execPath,
  [prismaCli, "migrate", "deploy"],
  {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: databaseUrl },
  }
);

if (result.error) {
  console.error("Could not start the Prisma migration command.");
  process.exitCode = 1;
} else {
  process.exitCode = result.status ?? 1;
}
