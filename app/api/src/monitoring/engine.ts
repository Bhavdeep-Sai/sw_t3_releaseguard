import {
  MAX_APPROVED_ENDPOINTS,
  type ApprovedEndpoint,
} from "./config.js";
import { performHealthCheck } from "./check.js";
import type { MonitoringRepository, MonitoredServiceRecord } from "./repository.js";

export const MONITOR_INTERVAL_MS = 10_000;
export const MONITOR_TIMEOUT_MS = 2_000;

export class MonitoringEngine {
  private readonly inFlightServices = new Set<string>();
  private activeCycle: Promise<void> | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly repository: MonitoringRepository,
    private readonly approvedEndpoints: readonly ApprovedEndpoint[]
  ) {}

  start(): void {
    if (this.timer) return;

    this.scheduleCycle();
    this.timer = setInterval(() => this.scheduleCycle(), MONITOR_INTERVAL_MS);
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.activeCycle;
  }

  async runCycle(): Promise<void> {
    if (this.activeCycle) return this.activeCycle;
    const cycle = this.executeCycle();
    const trackedCycle = cycle.finally(() => {
      this.activeCycle = null;
    });
    this.activeCycle = trackedCycle;
    return trackedCycle;
  }

  private async executeCycle(): Promise<void> {
    const services = await this.repository.synchronizeApprovedServices(
      this.approvedEndpoints.slice(0, MAX_APPROVED_ENDPOINTS)
    );
    const results = await Promise.allSettled(
      services
        .slice(0, MAX_APPROVED_ENDPOINTS)
        .map((service) => this.checkService(service))
    );
    for (const result of results) {
      if (result.status === "rejected") {
        console.error(
          JSON.stringify({
            level: "error",
            service: "releaseguard-api",
            event: "monitoring_check_persistence_failed",
            errorName:
              result.reason instanceof Error
                ? result.reason.name
                : "UnknownError",
            timestamp: new Date().toISOString(),
          })
        );
      }
    }
  }

  private scheduleCycle(): void {
    void this.runCycle().catch((error: unknown) => {
      console.error(
        JSON.stringify({
          level: "error",
          service: "releaseguard-api",
          event: "monitoring_cycle_failed",
          errorName: error instanceof Error ? error.name : "UnknownError",
          timestamp: new Date().toISOString(),
        })
      );
    });
  }

  private async checkService(service: MonitoredServiceRecord): Promise<void> {
    if (this.inFlightServices.has(service.id)) return;
    this.inFlightServices.add(service.id);

    try {
      const result = await performHealthCheck(
        service.url,
        this.approvedEndpoints,
        fetch,
        MONITOR_TIMEOUT_MS
      );
      await this.repository.recordCheck(service.id, result);
    } finally {
      this.inFlightServices.delete(service.id);
    }
  }
}

export function createMonitoringEngine(
  repository: MonitoringRepository,
  approvedEndpoints: readonly ApprovedEndpoint[]
): MonitoringEngine {
  return new MonitoringEngine(repository, approvedEndpoints);
}
