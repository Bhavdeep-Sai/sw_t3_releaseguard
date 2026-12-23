import http from "node:http";

const PORT = Number.parseInt(process.env.PORT ?? "8080", 10);
// Release identity and health behaviour are baked at image build time
// so future healthy vs faulty release images represent genuine versioned builds.
const APP_VERSION = process.env.APP_VERSION ?? "1.0.0";
const RELEASE_HEALTH_MODE = process.env.RELEASE_HEALTH_MODE ?? "healthy";

function sendJson(
  res: http.ServerResponse,
  statusCode: number,
  body: Record<string, unknown>
): void {
  res.writeHead(statusCode, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  const path = (req.url ?? "/").split("?")[0];

  if (req.method === "GET" && path === "/live") {
    return sendJson(res, 200, {
      status: "alive",
      service: "releaseguard-demo",
      version: APP_VERSION,
      timestamp: new Date().toISOString(),
    });
  }

  if (req.method === "GET" && path === "/health") {
    if (RELEASE_HEALTH_MODE === "faulty") {
      return sendJson(res, 503, {
        status: "unhealthy",
        service: "releaseguard-demo",
        version: APP_VERSION,
        error: "Simulated failure in faulty release image",
        timestamp: new Date().toISOString(),
      });
    }

    return sendJson(res, 200, {
      status: "healthy",
      service: "releaseguard-demo",
      version: APP_VERSION,
      timestamp: new Date().toISOString(),
    });
  }

  if (req.method === "GET" && path === "/version") {
    return sendJson(res, 200, {
      service: "releaseguard-demo",
      version: APP_VERSION,
      timestamp: new Date().toISOString(),
    });
  }

  return sendJson(res, 404, {
    error: "Not found",
    path,
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(
    JSON.stringify({
      level: "info",
      service: "releaseguard-demo",
      event: "server_started",
      port: PORT,
      version: APP_VERSION,
      mode: RELEASE_HEALTH_MODE,
      timestamp: new Date().toISOString(),
    })
  );
});

const shutdown = (signal: string) => {
  console.log(
    JSON.stringify({
      level: "info",
      service: "releaseguard-demo",
      event: "shutdown_initiated",
      signal,
      timestamp: new Date().toISOString(),
    })
  );
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
