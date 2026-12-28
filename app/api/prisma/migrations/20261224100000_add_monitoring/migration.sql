CREATE TYPE "HealthStatus" AS ENUM ('Healthy', 'Unhealthy', 'Unknown');

CREATE TABLE "monitored_services" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "url" VARCHAR(2048) NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "currentStatus" "HealthStatus" NOT NULL DEFAULT 'Unknown',
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "lastCheckedAt" TIMESTAMPTZ(3),
    "lastHttpStatus" INTEGER,
    "lastLatencyMs" INTEGER,
    "lastError" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "monitored_services_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "health_checks" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "checkedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "HealthStatus" NOT NULL,
    "httpStatus" INTEGER,
    "latencyMs" INTEGER NOT NULL,
    "errorMessage" VARCHAR(500),

    CONSTRAINT "health_checks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "monitored_services_url_key" ON "monitored_services"("url");
CREATE INDEX "monitored_services_isEnabled_idx" ON "monitored_services"("isEnabled");
CREATE INDEX "health_checks_serviceId_checkedAt_idx" ON "health_checks"("serviceId", "checkedAt");

ALTER TABLE "health_checks"
ADD CONSTRAINT "health_checks_serviceId_fkey"
FOREIGN KEY ("serviceId") REFERENCES "monitored_services"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
