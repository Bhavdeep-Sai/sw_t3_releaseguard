import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { getApprovedEndpoints } from "../monitoring/config.js";
import { performHealthCheck } from "../monitoring/check.js";
import { MonitoringEngine } from "../monitoring/engine.js";
import type {
  MonitoringRepository,
  MonitoredServiceRecord,
} from "../monitoring/repository.js";

const approvedEndpoints = getApprovedEndpoints(undefined);
const monitoredService: MonitoredServiceRecord = {
  id: "service-1",
  name: "demo-service",
  url: approvedEndpoints[0].url,
  isEnabled: true,
  currentStatus: "Healthy",
  consecutiveFailures: 0,
  lastCheckedAt: new Date(Date.now() - 1_000),
  lastHttpStatus: 200,
  lastLatencyMs: 12,
  lastError: null,
};

const noIncidents = vi.fn().mockResolvedValue([]);

describe("monitoring configuration and checks", () => {
  it("uses the internal demo health endpoint as the default allowlist", () => {
    expect(approvedEndpoints).toEqual([
      { name: "demo-service", url: "http://demo-service:8080/health" },
    ]);
  });

  it("rejects more than three approved endpoints", () => {
    expect(() =>
      getApprovedEndpoints(
        "http://one.example/health,http://two.example/health,http://three.example/health,http://four.example/health"
      )
    ).toThrow("At most 3 monitoring endpoints are allowed.");
  });

  it("allows internal endpoints only when explicitly included in the operator allowlist", () => {
    expect(
      getApprovedEndpoints("http://127.0.0.1:8080/health")
    ).toEqual([{ name: "127.0.0.1", url: "http://127.0.0.1:8080/health" }]);
  });

  it("rejects non-HTTP protocols, credentials, query strings, and fragments", () => {
    for (const endpoint of [
      "ftp://service.example/health",
      "http://user:pass@service.example/health",
      "http://service.example/health?debug=1",
      "http://service.example/health#fragment",
    ]) {
      expect(() => getApprovedEndpoints(endpoint)).toThrow();
    }
  });

  it("records a successful health check with the HTTP status and latency", async () => {
    const fetcher: typeof fetch = async (_url, init) => {
      expect(init?.method).toBe("GET");
      expect(init?.redirect).toBe("manual");
      return new Response(null, { status: 200 });
    };

    const result = await performHealthCheck(
      approvedEndpoints[0].url,
      approvedEndpoints,
      fetcher
    );

    expect(result).toMatchObject({
      status: "Healthy",
      httpStatus: 200,
      errorMessage: null,
    });
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(result.checkedAt).toBeInstanceOf(Date);
  });

  it("records non-success HTTP responses as sanitized failures", async () => {
    const fetcher: typeof fetch = async () => new Response(null, { status: 503 });

    const result = await performHealthCheck(
      approvedEndpoints[0].url,
      approvedEndpoints,
      fetcher
    );

    expect(result).toMatchObject({
      status: "Unhealthy",
      httpStatus: 503,
      errorMessage: "HTTP 503",
    });
  });

  it("records connection failures without exposing endpoint details", async () => {
    const fetcher: typeof fetch = async () => {
      throw new Error("connection failed for http://user:secret@host");
    };

    const result = await performHealthCheck(
      approvedEndpoints[0].url,
      approvedEndpoints,
      fetcher
    );

    expect(result.status).toBe("Unhealthy");
    expect(result.errorMessage).toBe("Connection failed");
    expect(JSON.stringify(result)).not.toContain("secret");
  });

  it("records request timeouts without exposing raw network errors", async () => {
    const fetcher: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new Error("raw endpoint and credential details"));
        });
      });

    const result = await performHealthCheck(
      approvedEndpoints[0].url,
      approvedEndpoints,
      fetcher,
      5
    );

    expect(result.status).toBe("Unhealthy");
    expect(result.errorMessage).toBe("Request timed out");
    expect(JSON.stringify(result)).not.toContain("credential");
  });

  it("rejects unapproved destinations before making a request", async () => {
    const fetcher = vi.fn<typeof fetch>();

    await expect(
      performHealthCheck(
        "http://127.0.0.1:8080/admin",
        approvedEndpoints,
        fetcher
      )
    ).rejects.toThrow("Unapproved monitoring endpoint.");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("rejects redirects instead of following their Location", async () => {
    const fetcher: typeof fetch = async (_url, init) => {
      expect(init?.redirect).toBe("manual");
      return new Response(null, {
        status: 302,
        headers: { location: "http://127.0.0.1/admin" },
      });
    };

    const result = await performHealthCheck(
      approvedEndpoints[0].url,
      approvedEndpoints,
      fetcher
    );

    expect(result).toMatchObject({
      status: "Unhealthy",
      httpStatus: 302,
      errorMessage: "Redirect rejected",
    });
  });

  it("does not start overlapping monitoring cycles", async () => {
    let releaseSynchronization!: () => void;
    const synchronizationGate = new Promise<void>((resolve) => {
      releaseSynchronization = resolve;
    });
    const repository: MonitoringRepository = {
      synchronizeApprovedServices: vi.fn(async () => {
        await synchronizationGate;
        return [];
      }),
      listEnabledServices: vi.fn().mockResolvedValue([]),
      listIncidents: noIncidents,
      recordCheck: vi.fn(),
    };
    const engine = new MonitoringEngine(repository, approvedEndpoints);

    const firstCycle = engine.runCycle();
    const secondCycle = engine.runCycle();
    expect(repository.synchronizeApprovedServices).toHaveBeenCalledTimes(1);

    releaseSynchronization();
    await Promise.all([firstCycle, secondCycle]);
  });
});

describe("GET /api/status", () => {
  it("returns the agreed monitoring fields and summary counts", async () => {
    const repository: MonitoringRepository = {
      synchronizeApprovedServices: vi.fn(),
      listEnabledServices: vi.fn().mockResolvedValue([monitoredService]),
      listIncidents: noIncidents,
      recordCheck: vi.fn(),
    };
    const app = createApp({
      pingDatabase: vi.fn().mockResolvedValue(undefined),
      readyTimeoutMs: 500,
      monitoringRepository: repository,
      enableRequestLogging: false,
    });

    const response = await request(app).get("/api/status");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      pollIntervalSeconds: 10,
      timeoutMs: 2000,
      summary: {
        totalServices: 1,
        healthyServices: 1,
        unhealthyServices: 0,
        unknownServices: 0,
      },
      services: [
        {
          id: "service-1",
          name: "demo-service",
          currentStatus: "Healthy",
          consecutiveFailures: 0,
          lastHttpStatus: 200,
          lastLatencyMs: 12,
          lastError: null,
          activeIncident: null,
        },
      ],
      incidents: { active: [], recentlyResolved: [] },
    });
    expect(Number.isNaN(Date.parse(response.body.generatedAt))).toBe(false);
    expect(response.body.services[0].lastCheckedAt).toBe(
      monitoredService.lastCheckedAt?.toISOString()
    );
  });

  it("reports stale check data as Unknown", async () => {
    const repository: MonitoringRepository = {
      synchronizeApprovedServices: vi.fn(),
      listEnabledServices: vi.fn().mockResolvedValue([
        { ...monitoredService, lastCheckedAt: new Date(0) },
      ]),
      listIncidents: noIncidents,
      recordCheck: vi.fn(),
    };
    const app = createApp({
      pingDatabase: vi.fn().mockResolvedValue(undefined),
      readyTimeoutMs: 500,
      monitoringRepository: repository,
      enableRequestLogging: false,
    });

    const response = await request(app).get("/api/status");

    expect(response.body.services[0].currentStatus).toBe("Unknown");
    expect(response.body.summary.unknownServices).toBe(1);
  });

  it("requires authentication when an authentication store is configured", async () => {
    const repository: MonitoringRepository = {
      synchronizeApprovedServices: vi.fn(),
      listEnabledServices: vi.fn().mockResolvedValue([]),
      listIncidents: noIncidents,
      recordCheck: vi.fn(),
    };
    const app = createApp({
      pingDatabase: vi.fn().mockResolvedValue(undefined),
      readyTimeoutMs: 500,
      authStore: {
        user: { create: vi.fn(), findUnique: vi.fn() },
        session: {
          create: vi.fn(),
          findUnique: vi.fn().mockResolvedValue(null),
          deleteMany: vi.fn(),
        },
      },
      monitoringRepository: repository,
      enableRequestLogging: false,
    });

    const response = await request(app).get("/api/status");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
    expect(repository.listEnabledServices).not.toHaveBeenCalled();
  });

  it("returns persisted active and recently resolved incidents in the status payload", async () => {
    const activeIncident = {
      id: "incident-1",
      serviceId: monitoredService.id,
      status: "ACTIVE" as const,
      openedAt: new Date(Date.now() - 10_000),
      closedAt: null,
      failureCount: 3,
      triggerError: "HTTP 503",
    };
    const repository: MonitoringRepository = {
      synchronizeApprovedServices: vi.fn(),
      listEnabledServices: vi.fn().mockResolvedValue([monitoredService]),
      listIncidents: vi.fn(
        async (options?: { status?: "ACTIVE" | "RESOLVED" }) =>
          options?.status === "ACTIVE" ? [activeIncident] : []
      ),
      recordCheck: vi.fn(),
    };
    const app = createApp({
      pingDatabase: vi.fn().mockResolvedValue(undefined),
      readyTimeoutMs: 500,
      monitoringRepository: repository,
      enableRequestLogging: false,
    });

    const response = await request(app).get("/api/status");

    expect(response.status).toBe(200);
    expect(response.body.summary.activeIncidents).toBe(1);
    expect(response.body.services[0].activeIncident).toMatchObject({
      id: "incident-1",
      failureCount: 3,
    });
    expect(response.body.incidents.active[0]).toMatchObject({
      status: "ACTIVE",
      triggerError: "HTTP 503",
    });
  });

  it("exposes incident history and validates optional incident status", async () => {
    const repository: MonitoringRepository = {
      synchronizeApprovedServices: vi.fn(),
      listEnabledServices: vi.fn().mockResolvedValue([]),
      listIncidents: vi.fn().mockResolvedValue([]),
      recordCheck: vi.fn(),
    };
    const app = createApp({
      pingDatabase: vi.fn().mockResolvedValue(undefined),
      readyTimeoutMs: 500,
      monitoringRepository: repository,
      enableRequestLogging: false,
    });

    const response = await request(app).get("/api/incidents?status=INVALID");

    expect(response.status).toBe(400);
    expect(repository.listIncidents).not.toHaveBeenCalled();
  });
});
