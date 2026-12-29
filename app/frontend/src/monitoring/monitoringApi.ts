export type ServiceStatus = "Healthy" | "Unhealthy" | "Unknown";
export type IncidentStatus = "ACTIVE" | "RESOLVED";

export interface MonitoredService {
  id: string;
  name: string;
  currentStatus: ServiceStatus;
  lastCheckedAt: string | null;
  lastHttpStatus: number | null;
  lastLatencyMs: number | null;
  lastError: string | null;
  consecutiveFailures: number;
  activeIncident: IncidentRecord | null;
}

export interface IncidentRecord {
  id: string;
  serviceId: string;
  status: IncidentStatus;
  openedAt: string;
  closedAt: string | null;
  failureCount: number;
  triggerError: string | null;
}

export interface StatusSummary {
  totalServices: number;
  healthyServices: number;
  unhealthyServices: number;
  unknownServices: number;
  activeIncidents: number;
}

export interface MonitoringStatus {
  generatedAt: string | null;
  pollIntervalSeconds: number;
  summary: StatusSummary;
  services: MonitoredService[];
  incidents: {
    active: IncidentRecord[];
    recentlyResolved: IncidentRecord[];
  };
}

export class MonitoringApiError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "MonitoringApiError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || numberOrNull(value) !== null;
}

function parseIncident(value: unknown): IncidentRecord | null {
  if (!isRecord(value)) return null;
  const failureCount = numberOrNull(value.failureCount);
  if (
    typeof value.id !== "string" ||
    !value.id ||
    typeof value.serviceId !== "string" ||
    !value.serviceId ||
    (value.status !== "ACTIVE" && value.status !== "RESOLVED") ||
    typeof value.openedAt !== "string" ||
    !isNullableString(value.closedAt) ||
    failureCount === null ||
    !isNullableString(value.triggerError)
  ) {
    return null;
  }

  return {
    id: value.id,
    serviceId: value.serviceId,
    status: value.status,
    openedAt: value.openedAt,
    closedAt: value.closedAt,
    failureCount,
    triggerError: value.triggerError,
  };
}

function parseService(value: unknown): MonitoredService | null {
  if (!isRecord(value)) return null;
  const consecutiveFailures = numberOrNull(value.consecutiveFailures);
  const activeIncident =
    value.activeIncident === null ? null : parseIncident(value.activeIncident);
  if (
    typeof value.id !== "string" ||
    !value.id ||
    typeof value.name !== "string" ||
    !value.name ||
    (value.currentStatus !== "Healthy" &&
      value.currentStatus !== "Unhealthy" &&
      value.currentStatus !== "Unknown") ||
    !isNullableString(value.lastCheckedAt) ||
    !isNullableNumber(value.lastHttpStatus) ||
    !isNullableNumber(value.lastLatencyMs) ||
    !isNullableString(value.lastError) ||
    consecutiveFailures === null ||
    (value.activeIncident !== null && !activeIncident)
  ) {
    return null;
  }

  return {
    id: value.id,
    name: value.name,
    currentStatus: value.currentStatus,
    lastCheckedAt: value.lastCheckedAt,
    lastHttpStatus: numberOrNull(value.lastHttpStatus),
    lastLatencyMs: numberOrNull(value.lastLatencyMs),
    lastError: value.lastError,
    consecutiveFailures,
    activeIncident,
  };
}

export async function fetchMonitoringStatus(
  signal?: AbortSignal
): Promise<MonitoringStatus> {
  let response: Response;
  try {
    response = await fetch("/api/status", {
      cache: "no-store",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new MonitoringApiError(
      "Could not connect to the monitoring API.",
      "NETWORK_ERROR",
      0
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (response.status === 401) {
    throw new MonitoringApiError(
      "Your session has expired. Sign in again.",
      "SESSION_EXPIRED",
      401
    );
  }

  if (!response.ok) {
    const body = isRecord(payload) ? payload : null;
    const error = isRecord(body?.error) ? body.error : null;
    throw new MonitoringApiError(
      typeof error?.message === "string"
        ? error.message
        : "The monitoring API request failed.",
      typeof error?.code === "string" ? error.code : "REQUEST_FAILED",
      response.status
    );
  }

  const root =
    isRecord(payload) && isRecord(payload.data) ? payload.data : payload;
  if (
    !isRecord(root) ||
    typeof root.generatedAt !== "string" ||
    typeof root.pollIntervalSeconds !== "number" ||
    !Array.isArray(root.services) ||
    !isRecord(root.summary) ||
    !isRecord(root.incidents) ||
    !Array.isArray(root.incidents.active) ||
    !Array.isArray(root.incidents.recentlyResolved)
  ) {
    throw new MonitoringApiError(
      "The monitoring API returned an unexpected response.",
      "INVALID_RESPONSE",
      response.status
    );
  }

  const services = root.services
    .map(parseService)
    .filter((service): service is MonitoredService => service !== null);
  const active = root.incidents.active
    .map(parseIncident)
    .filter((incident): incident is IncidentRecord => incident !== null);
  const recentlyResolved = root.incidents.recentlyResolved
    .map(parseIncident)
    .filter((incident): incident is IncidentRecord => incident !== null);
  if (
    services.length !== root.services.length ||
    active.length !== root.incidents.active.length ||
    recentlyResolved.length !== root.incidents.recentlyResolved.length
  ) {
    throw new MonitoringApiError(
      "The monitoring API returned an unexpected response.",
      "INVALID_RESPONSE",
      response.status
    );
  }

  const summaryRoot = root.summary;
  if (
    typeof summaryRoot.totalServices !== "number" ||
    typeof summaryRoot.healthyServices !== "number" ||
    typeof summaryRoot.unhealthyServices !== "number" ||
    typeof summaryRoot.activeIncidents !== "number"
  ) {
    throw new MonitoringApiError(
      "The monitoring API returned an unexpected response.",
      "INVALID_RESPONSE",
      response.status
    );
  }

  const summary: StatusSummary = {
    totalServices: summaryRoot.totalServices,
    healthyServices: summaryRoot.healthyServices,
    unhealthyServices: summaryRoot.unhealthyServices,
    unknownServices:
      typeof summaryRoot.unknownServices === "number"
        ? summaryRoot.unknownServices
        : services.filter((service) => service.currentStatus === "Unknown")
            .length,
    activeIncidents: summaryRoot.activeIncidents,
  };

  return {
    generatedAt: root.generatedAt,
    pollIntervalSeconds: root.pollIntervalSeconds,
    summary,
    services,
    incidents: { active, recentlyResolved },
  };
}
