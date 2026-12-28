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
  consecutiveFailures?: number;
  activeIncident?: IncidentRecord | null;
}

export interface IncidentRecord {
  id: string;
  serviceId: string;
  status: IncidentStatus;
  openedAt: string;
  closedAt: string | null;
  failureCount?: number;
  triggerError?: string | null;
}

export interface StatusSummary {
  totalServices: number;
  healthyServices: number;
  unhealthyServices: number;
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

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseStatus(value: unknown): ServiceStatus {
  if (value === "Healthy" || value === "Unhealthy") return value;
  return "Unknown";
}

function parseIncident(value: unknown): IncidentRecord | null {
  if (!isRecord(value)) return null;
  const id = typeof value.id === "string" ? value.id : "";
  const serviceId =
    typeof value.serviceId === "string" ? value.serviceId : "";
  const openedAt =
    typeof value.openedAt === "string" ? value.openedAt : "";
  if (!id || !serviceId || !openedAt) return null;

  return {
    id,
    serviceId,
    status: value.status === "RESOLVED" ? "RESOLVED" : "ACTIVE",
    openedAt,
    closedAt: stringOrNull(value.closedAt),
    failureCount:
      typeof value.failureCount === "number" ? value.failureCount : undefined,
    triggerError: stringOrNull(value.triggerError),
  };
}

function parseService(value: unknown): MonitoredService | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || typeof value.name !== "string") {
    return null;
  }

  return {
    id: value.id,
    name: value.name,
    currentStatus: parseStatus(value.currentStatus),
    lastCheckedAt: stringOrNull(value.lastCheckedAt),
    lastHttpStatus: numberOrNull(value.lastHttpStatus),
    lastLatencyMs: numberOrNull(value.lastLatencyMs),
    lastError: stringOrNull(value.lastError),
    consecutiveFailures:
      typeof value.consecutiveFailures === "number"
        ? value.consecutiveFailures
        : undefined,
    activeIncident: parseIncident(value.activeIncident),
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
  if (!isRecord(root) || !Array.isArray(root.services)) {
    throw new MonitoringApiError(
      "The monitoring API returned an unexpected response.",
      "INVALID_RESPONSE",
      response.status
    );
  }

  const services = root.services
    .map(parseService)
    .filter((service): service is MonitoredService => service !== null);
  const incidentRoot = isRecord(root.incidents) ? root.incidents : {};
  const active = Array.isArray(incidentRoot.active)
    ? incidentRoot.active
        .map(parseIncident)
        .filter((incident): incident is IncidentRecord => incident !== null)
    : [];
  const recentlyResolved = Array.isArray(incidentRoot.recentlyResolved)
    ? incidentRoot.recentlyResolved
        .map(parseIncident)
        .filter((incident): incident is IncidentRecord => incident !== null)
    : [];

  const healthyServices = services.filter(
    (service) => service.currentStatus === "Healthy"
  ).length;
  const unhealthyServices = services.filter(
    (service) => service.currentStatus === "Unhealthy"
  ).length;

  const summaryRoot = isRecord(root.summary) ? root.summary : null;
  const summary: StatusSummary = {
    totalServices:
      typeof summaryRoot?.totalServices === "number"
        ? summaryRoot.totalServices
        : services.length,
    healthyServices:
      typeof summaryRoot?.healthyServices === "number"
        ? summaryRoot.healthyServices
        : healthyServices,
    unhealthyServices:
      typeof summaryRoot?.unhealthyServices === "number"
        ? summaryRoot.unhealthyServices
        : unhealthyServices,
    activeIncidents:
      typeof summaryRoot?.activeIncidents === "number"
        ? summaryRoot.activeIncidents
        : active.length,
  };

  return {
    generatedAt: stringOrNull(root.generatedAt),
    pollIntervalSeconds:
      typeof root.pollIntervalSeconds === "number"
        ? root.pollIntervalSeconds
        : 10,
    summary,
    services,
    incidents: { active, recentlyResolved },
  };
}
