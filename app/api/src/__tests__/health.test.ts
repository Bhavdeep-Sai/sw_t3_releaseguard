import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";

describe("ReleaseGuard API foundation endpoints", () => {
  it("GET /api/health returns HTTP 200 with healthy service status", async () => {
    const app = createApp({
      pingDatabase: vi.fn().mockResolvedValue(undefined),
      readyTimeoutMs: 500,
      enableRequestLogging: false,
    });

    const response = await request(app).get("/api/health");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: "healthy",
      service: "releaseguard-api",
    });
    expect(typeof response.body.timestamp).toBe("string");
    expect(Number.isNaN(Date.parse(response.body.timestamp))).toBe(false);
  });

  it("GET /api/ready returns HTTP 200 when PostgreSQL query succeeds", async () => {
    const pingDatabase = vi.fn().mockResolvedValue(undefined);
    const app = createApp({
      pingDatabase,
      readyTimeoutMs: 500,
      enableRequestLogging: false,
    });

    const response = await request(app).get("/api/ready");

    expect(pingDatabase).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: "ready",
      service: "releaseguard-api",
      database: "connected",
    });
    expect(typeof response.body.timestamp).toBe("string");
  });

  it("GET /api/ready returns HTTP 503 when PostgreSQL is unavailable without leaking secrets", async () => {
    const sensitiveError = new Error(
      "connect ECONNREFUSED postgresql://secret_user:super_secret_pw@postgres:5432/releaseguard"
    );
    const app = createApp({
      pingDatabase: vi.fn().mockRejectedValue(sensitiveError),
      readyTimeoutMs: 500,
      enableRequestLogging: false,
    });

    const response = await request(app).get("/api/ready");
    const serialized = JSON.stringify(response.body);

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      status: "not_ready",
      service: "releaseguard-api",
      database: "disconnected",
    });
    expect(serialized).not.toContain("super_secret_pw");
    expect(serialized).not.toContain("postgresql://");
    expect(serialized).not.toContain("postgres:5432");
  });

  it("GET /api/ready returns HTTP 503 when the readiness query times out", async () => {
    const slowPing = () => new Promise<void>(() => {});
    const app = createApp({
      pingDatabase: slowPing,
      readyTimeoutMs: 50,
      enableRequestLogging: false,
    });

    const response = await request(app).get("/api/ready");

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      status: "not_ready",
      database: "disconnected",
    });
  });

  it("returns structured 404 JSON for unknown routes", async () => {
    const app = createApp({
      pingDatabase: vi.fn().mockResolvedValue(undefined),
      readyTimeoutMs: 500,
      enableRequestLogging: false,
    });

    const response = await request(app).get("/api/does-not-exist");

    expect(response.status).toBe(404);
    expect(response.body.error).toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
