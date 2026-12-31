import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("monitoring dashboard", () => {
  it("renders API-derived healthy and unhealthy service summaries", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            generatedAt: "2026-12-28T04:00:00.000Z",
            pollIntervalSeconds: 10,
            summary: {
              totalServices: 3,
              healthyServices: 1,
              unhealthyServices: 1,
              unknownServices: 1,
              activeIncidents: 1,
            },
            services: [
              {
                id: "service-1",
                name: "Checkout API",
                currentStatus: "Healthy",
                lastCheckedAt: "2026-12-28T04:00:00.000Z",
                lastHttpStatus: 200,
                lastLatencyMs: 84,
                lastError: null,
                consecutiveFailures: 0,
                activeIncident: null,
              },
              {
                id: "service-2",
                name: "Catalog API",
                currentStatus: "Unhealthy",
                lastCheckedAt: "2026-12-28T04:00:00.000Z",
                lastHttpStatus: 503,
                lastLatencyMs: 421,
                lastError: "Service unavailable",
                consecutiveFailures: 3,
                activeIncident: {
                  id: "incident-1",
                  serviceId: "service-2",
                  status: "ACTIVE",
                  openedAt: "2026-12-28T03:55:00.000Z",
                  closedAt: null,
                  failureCount: 3,
                  triggerError: "Service unavailable",
                },
              },
              {
                id: "service-3",
                name: "Search API",
                currentStatus: "Unknown",
                lastCheckedAt: null,
                lastHttpStatus: null,
                lastLatencyMs: null,
                lastError: null,
                consecutiveFailures: 0,
                activeIncident: null,
              },
            ],
            incidents: {
              active: [
                {
                  id: "incident-1",
                  serviceId: "service-2",
                  status: "ACTIVE",
                  openedAt: "2026-12-28T03:55:00.000Z",
                  closedAt: null,
                  failureCount: 3,
                  triggerError: "Service unavailable",
                },
              ],
              recentlyResolved: [
                {
                  id: "incident-2",
                  serviceId: "service-1",
                  status: "RESOLVED",
                  openedAt: "2026-12-28T03:40:00.000Z",
                  closedAt: "2026-12-28T03:45:00.000Z",
                  failureCount: 3,
                  triggerError: "Connection timed out",
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    render(<App />);

    expect(await screen.findAllByText("Checkout API")).toHaveLength(2);
    expect(screen.getAllByText("Catalog API").length).toBeGreaterThan(0);
    expect(screen.getByText("Search API")).toBeInTheDocument();
    expect(screen.getByLabelText("Total services: 3")).toBeInTheDocument();
    expect(screen.getByLabelText("Healthy: 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Unhealthy: 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Unknown: 1")).toBeInTheDocument();
    expect(screen.getByText("Unknown", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("HTTP 503")).toBeInTheDocument();
    expect(screen.getByText("ACTIVE")).toBeInTheDocument();
    expect(screen.getByText("RESOLVED")).toBeInTheDocument();
    expect(screen.getAllByText("Recovered", { selector: "dt" })).toHaveLength(2);
  });

  it("notifies the application when the monitoring session expires", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            error: {
              code: "SESSION_EXPIRED",
              message: "Your session has expired. Sign in again.",
            },
          }),
          { status: 401 }
        )
      )
    );
    const onSessionExpired = vi.fn();

    render(<App onSessionExpired={onSessionExpired} />);

    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledOnce());
    expect(
      screen.queryByText("Monitoring API unavailable")
    ).not.toBeInTheDocument();
  });

  it("shows a loading state until the monitoring response arrives", async () => {
    let resolveResponse!: (response: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveResponse = resolve;
          })
      )
    );

    render(<App />);

    expect(screen.getByText("Loading application status...")).toBeInTheDocument();
    resolveResponse(
      new Response(
        JSON.stringify({
          generatedAt: "2026-12-30T00:00:00.000Z",
          pollIntervalSeconds: 10,
          summary: {
            totalServices: 0,
            healthyServices: 0,
            unhealthyServices: 0,
            unknownServices: 0,
            activeIncidents: 0,
          },
          services: [],
          incidents: { active: [], recentlyResolved: [] },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    expect(await screen.findByText("No monitored services")).toBeInTheDocument();
  });

  it("shows an API failure state and supports manual retry", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: "REQUEST_FAILED", message: "Monitoring unavailable" } }), {
          status: 503,
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            generatedAt: "2026-12-28T04:00:00.000Z",
            pollIntervalSeconds: 10,
            summary: {
              totalServices: 0,
              healthyServices: 0,
              unhealthyServices: 0,
              unknownServices: 0,
              activeIncidents: 0,
            },
            services: [],
            incidents: { active: [], recentlyResolved: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<App />);

    expect(
      await screen.findByText("Monitoring API unavailable")
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() =>
      expect(screen.getByText("No monitored services")).toBeInTheDocument()
    );
  });

  it("shows stale status after a newer polling request fails", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            generatedAt: "2026-12-28T04:00:00.000Z",
            pollIntervalSeconds: 10,
            summary: {
              totalServices: 1,
              healthyServices: 1,
              unhealthyServices: 0,
              unknownServices: 0,
              activeIncidents: 0,
            },
            services: [
              {
                id: "service-1",
                name: "Stable API",
                currentStatus: "Healthy",
                lastCheckedAt: "2026-12-28T04:00:00.000Z",
                lastHttpStatus: 200,
                lastLatencyMs: 50,
                lastError: null,
                consecutiveFailures: 0,
                activeIncident: null,
              },
            ],
            incidents: { active: [], recentlyResolved: [] },
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Connection lost" } }), {
          status: 503,
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    expect(await screen.findByText("Stable API")).toBeInTheDocument();
    const refreshButton = screen.getByRole("button", { name: "Refresh" });
    await userEvent.setup().click(refreshButton);

    expect(
      await screen.findByText("Live status could not be verified")
    ).toBeInTheDocument();
  });
});
