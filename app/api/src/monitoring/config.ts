export interface ApprovedEndpoint {
  name: string;
  url: string;
}

export const MAX_APPROVED_ENDPOINTS = 3;
export const DEFAULT_MONITOR_ALLOWLIST = "http://demo-service:8080/health";

export function getApprovedEndpoints(
  configuredEndpoints: string | undefined
): ApprovedEndpoint[] {
  const entries = (
    configuredEndpoints === undefined
      ? DEFAULT_MONITOR_ALLOWLIST
      : configuredEndpoints
  )
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);

  if (entries.length > MAX_APPROVED_ENDPOINTS) {
    throw new Error(`At most ${MAX_APPROVED_ENDPOINTS} monitoring endpoints are allowed.`);
  }

  const endpoints = entries.map((entry) => {
    let parsed: URL;
    try {
      parsed = new URL(entry);
    } catch {
      throw new Error("MONITOR_ALLOWLIST must contain valid absolute URLs.");
    }

    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.username.length > 0 ||
      parsed.password.length > 0 ||
      parsed.search.length > 0 ||
      parsed.hash.length > 0 ||
      parsed.href !== entry
    ) {
      throw new Error("MONITOR_ALLOWLIST entries must be canonical HTTP(S) URLs without credentials, queries, or fragments.");
    }

    return { name: parsed.hostname, url: parsed.href };
  });

  if (new Set(endpoints.map(({ url }) => url)).size !== endpoints.length) {
    throw new Error("MONITOR_ALLOWLIST entries must be unique.");
  }

  return endpoints;
}
