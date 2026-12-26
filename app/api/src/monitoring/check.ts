import type { ApprovedEndpoint } from "./config.js";

export type CheckStatus = "Healthy" | "Unhealthy";

export interface HealthCheckResult {
  checkedAt: Date;
  status: CheckStatus;
  httpStatus: number | null;
  latencyMs: number;
  errorMessage: string | null;
}

export async function performHealthCheck(
  url: string,
  approvedEndpoints: readonly ApprovedEndpoint[],
  fetcher: typeof fetch = fetch,
  timeoutMs = 2_000
): Promise<HealthCheckResult> {
  if (!approvedEndpoints.some((endpoint) => endpoint.url === url)) {
    throw new Error("Unapproved monitoring endpoint.");
  }

  const controller = new AbortController();
  const startedAt = performance.now();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetcher(url, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
    });
    await response.body?.cancel();
    const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));

    if (response.status >= 300 && response.status < 400) {
      return {
        checkedAt: new Date(),
        status: "Unhealthy",
        httpStatus: response.status,
        latencyMs,
        errorMessage: "Redirect rejected",
      };
    }

    if (!response.ok) {
      return {
        checkedAt: new Date(),
        status: "Unhealthy",
        httpStatus: response.status,
        latencyMs,
        errorMessage: `HTTP ${response.status}`,
      };
    }

    return {
      checkedAt: new Date(),
      status: "Healthy",
      httpStatus: response.status,
      latencyMs,
      errorMessage: null,
    };
  } catch {
    return {
      checkedAt: new Date(),
      status: "Unhealthy",
      httpStatus: null,
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
      errorMessage: timedOut ? "Request timed out" : "Connection failed",
    };
  } finally {
    clearTimeout(timeout);
  }
}
