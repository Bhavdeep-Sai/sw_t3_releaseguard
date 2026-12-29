import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchMonitoringStatus,
  MonitoringApiError,
} from "./monitoringApi";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchMonitoringStatus", () => {
  it("reads the backend status payload and sends same-origin credentials", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          generatedAt: "2026-12-28T07:30:10.000Z",
          pollIntervalSeconds: 10,
          timeoutMs: 2000,
          summary: {
            totalServices: 1,
            healthyServices: 0,
            unhealthyServices: 0,
            unknownServices: 1,
            activeIncidents: 1,
          },
          services: [
            {
              id: "demo-service",
              name: "Demo Service",
              url: "http://demo-service:8080/health",
              currentStatus: "Unknown",
              consecutiveFailures: 3,
              lastCheckedAt: null,
              lastHttpStatus: null,
              lastLatencyMs: null,
              lastError: null,
              activeIncident: {
                id: "incident-1",
                serviceId: "demo-service",
                status: "ACTIVE",
                openedAt: "2026-12-28T07:30:00.000Z",
                closedAt: null,
                failureCount: 3,
                triggerError: "HTTP 503",
              },
            },
          ],
          incidents: {
            active: [
              {
                id: "incident-1",
                serviceId: "demo-service",
                status: "ACTIVE",
                openedAt: "2026-12-28T07:30:00.000Z",
                closedAt: null,
                failureCount: 3,
                triggerError: "HTTP 503",
              },
            ],
            recentlyResolved: [],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchMonitoringStatus()).resolves.toMatchObject({
      generatedAt: "2026-12-28T07:30:10.000Z",
      summary: { totalServices: 1, unknownServices: 1, activeIncidents: 1 },
      services: [
        {
          id: "demo-service",
          currentStatus: "Unknown",
          consecutiveFailures: 3,
          activeIncident: { id: "incident-1" },
        },
      ],
      incidents: { active: [{ id: "incident-1" }], recentlyResolved: [] },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/status",
      expect.objectContaining({
        cache: "no-store",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      })
    );
  });

  it("accepts the documented data envelope for the same status shape", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            data: {
              generatedAt: "2026-12-28T07:30:10.000Z",
              pollIntervalSeconds: 10,
              summary: {
                totalServices: 0,
                healthyServices: 0,
                unhealthyServices: 0,
                activeIncidents: 0,
              },
              services: [],
              incidents: { active: [], recentlyResolved: [] },
            },
          }),
          { status: 200 }
        )
      )
    );

    await expect(fetchMonitoringStatus()).resolves.toMatchObject({
      services: [],
      incidents: { active: [], recentlyResolved: [] },
    });
  });

  it("surfaces API errors and rejects malformed successful responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              error: {
                code: "MONITORING_UNAVAILABLE",
                message: "Monitoring data is temporarily unavailable.",
              },
            }),
            { status: 503 }
          )
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              generatedAt: "2026-12-28T07:30:10.000Z",
              pollIntervalSeconds: 10,
              summary: {
                totalServices: 1,
                healthyServices: 1,
                unhealthyServices: 0,
                activeIncidents: 0,
              },
              services: [{ id: "invalid-service" }],
              incidents: { active: [], recentlyResolved: [] },
            }),
            { status: 200 }
          )
        )
    );

    await expect(fetchMonitoringStatus()).rejects.toMatchObject({
      code: "MONITORING_UNAVAILABLE",
      status: 503,
    } satisfies Partial<MonitoringApiError>);
    await expect(fetchMonitoringStatus()).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
      status: 200,
    } satisfies Partial<MonitoringApiError>);
  });
});
