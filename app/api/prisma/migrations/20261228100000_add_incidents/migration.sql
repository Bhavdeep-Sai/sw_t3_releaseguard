CREATE TYPE "IncidentState" AS ENUM ('ACTIVE', 'RESOLVED');

CREATE TABLE "incidents" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "status" "IncidentState" NOT NULL DEFAULT 'ACTIVE',
    "openedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMPTZ(3),
    "failureCount" INTEGER NOT NULL,
    "triggerError" VARCHAR(500),

    CONSTRAINT "incidents_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "incidents_serviceId_status_openedAt_idx"
ON "incidents"("serviceId", "status", "openedAt");

CREATE UNIQUE INDEX "incidents_one_active_per_service_key"
ON "incidents"("serviceId")
WHERE "status" = 'ACTIVE';

ALTER TABLE "incidents"
ADD CONSTRAINT "incidents_serviceId_fkey"
FOREIGN KEY ("serviceId") REFERENCES "monitored_services"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
