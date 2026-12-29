import { isIP } from "node:net";

export interface ApprovedEndpoint {
  name: string;
  url: string;
}

export const MAX_APPROVED_ENDPOINTS = 3;
export const DEFAULT_MONITOR_ALLOWLIST = "http://demo-service:8080/health";

function isPrivateIPv4(hostname: string): boolean {
  const octets = hostname.split(".").map(Number);
  if (octets.length !== 4 || octets.some((octet) => octet < 0 || octet > 255)) {
    return false;
  }

  const [first, second, third] = octets;
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 &&
      (second === 168 ||
        (second === 0 && third === 0) ||
        (second === 0 && third === 2))) ||
    (first === 198 && (second === 18 || second === 19)) ||
    (first === 198 && second === 51 && third === 100) ||
    (first === 203 && second === 0 && third === 113) ||
    first >= 224
  );
}

function isPrivateOrInternalHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const ipVersion = isIP(normalized);

  if (ipVersion === 4) return isPrivateIPv4(normalized);
  if (ipVersion === 6) {
    return (
      normalized === "::" ||
      normalized === "::1" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      /^fe[89ab]/.test(normalized) ||
      normalized.startsWith("ff") ||
      normalized.startsWith("::ffff:")
    );
  }

  return (
    !normalized.includes(".") ||
    [
      ".localhost",
      ".local",
      ".internal",
      ".lan",
      ".home.arpa",
      ".intranet",
      ".localdomain",
      ".corp",
      ".private",
      ".home",
    ].some((suffix) => normalized.endsWith(suffix))
  );
}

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

    if (
      parsed.href !== DEFAULT_MONITOR_ALLOWLIST &&
      isPrivateOrInternalHostname(parsed.hostname)
    ) {
      throw new Error(
        "MONITOR_ALLOWLIST entries must not target private or internal destinations."
      );
    }

    return { name: parsed.hostname, url: parsed.href };
  });

  if (new Set(endpoints.map(({ url }) => url)).size !== endpoints.length) {
    throw new Error("MONITOR_ALLOWLIST entries must be unique.");
  }

  return endpoints;
}
