import { useCallback, useEffect, useState } from "react";
import type { AuthUser } from "./auth/authApi";

interface ApiHealthResponse {
  status?: string;
  service?: string;
  timestamp?: string;
}

interface ApiReadyResponse {
  status?: string;
  database?: string;
  timestamp?: string;
}

type CheckState = "loading" | "ok" | "error";

interface EndpointStatus {
  state: CheckState;
  httpStatus: number | null;
  label: string;
  detail: string;
  timestamp: string | null;
}

const INITIAL_STATUS: EndpointStatus = {
  state: "loading",
  httpStatus: null,
  label: "Checking...",
  detail: "Waiting for response from backend.",
  timestamp: null,
};

async function fetchJsonWithTimeout(url: string, timeoutMs = 4000) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    const text = await response.text();
    let json: Record<string, unknown> | null = null;
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      json = null;
    }
    return { response, json };
  } finally {
    window.clearTimeout(timer);
  }
}

interface AppProps {
  user?: AuthUser | null;
  onLogout?: () => Promise<void> | void;
  isLoggingOut?: boolean;
  logoutError?: string;
}

export default function App({
  user,
  onLogout,
  isLoggingOut = false,
  logoutError = "",
}: AppProps = {}) {
  const [apiStatus, setApiStatus] = useState<EndpointStatus>(INITIAL_STATUS);
  const [dbStatus, setDbStatus] = useState<EndpointStatus>(INITIAL_STATUS);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const checkStackStatus = useCallback(async () => {
    setIsRefreshing(true);

    // Check backend API liveness via relative /api/health
    const apiPromise = fetchJsonWithTimeout("/api/health")
      .then(({ response, json }) => {
        const data = json as ApiHealthResponse | null;
        if (response.ok && data?.status === "healthy") {
          setApiStatus({
            state: "ok",
            httpStatus: response.status,
            label: "Connected",
            detail: `Service ${data.service ?? "releaseguard-api"} responded normally.`,
            timestamp: typeof data.timestamp === "string" ? data.timestamp : null,
          });
        } else {
          setApiStatus({
            state: "error",
            httpStatus: response.status,
            label: "Unhealthy",
            detail: `Unexpected response from /api/health (HTTP ${response.status}).`,
            timestamp: typeof data?.timestamp === "string" ? data.timestamp : null,
          });
        }
      })
      .catch(() => {
        setApiStatus({
          state: "error",
          httpStatus: null,
          label: "Unreachable",
          detail: "Could not reach backend API via /api/health.",
          timestamp: null,
        });
      });

    // Check PostgreSQL readiness via relative /api/ready
    const dbPromise = fetchJsonWithTimeout("/api/ready")
      .then(({ response, json }) => {
        const data = json as ApiReadyResponse | null;
        if (response.ok && data?.status === "ready" && data?.database === "connected") {
          setDbStatus({
            state: "ok",
            httpStatus: response.status,
            label: "Ready",
            detail: "PostgreSQL connectivity check (SELECT 1) succeeded.",
            timestamp: typeof data.timestamp === "string" ? data.timestamp : null,
          });
        } else {
          setDbStatus({
            state: "error",
            httpStatus: response.status,
            label: "Not Ready",
            detail: `Database reported ${data?.database ?? "disconnected"} (HTTP ${response.status}).`,
            timestamp: typeof data?.timestamp === "string" ? data.timestamp : null,
          });
        }
      })
      .catch(() => {
        setDbStatus({
          state: "error",
          httpStatus: null,
          label: "Unreachable",
          detail: "Could not verify PostgreSQL readiness via /api/ready.",
          timestamp: null,
        });
      });

    await Promise.all([apiPromise, dbPromise]);
    setLastUpdated(new Date().toLocaleTimeString());
    setIsRefreshing(false);
  }, []);

  useEffect(() => {
    void checkStackStatus();
    const interval = window.setInterval(() => {
      void checkStackStatus();
    }, 10000);
    return () => window.clearInterval(interval);
  }, [checkStackStatus]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-5">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              ReleaseGuard
            </h1>
            <p className="text-sm text-slate-500">Deploy. Monitor. Recover.</p>
          </div>
          <div className="flex items-center gap-3">
            {user && (
              <span className="hidden text-xs text-slate-600 sm:inline">
                Signed in as{" "}
                <strong className="font-semibold text-slate-900">
                  {user.name}
                </strong>
              </span>
            )}
            {lastUpdated && (
              <span className="text-xs text-slate-500">
                Last checked: {lastUpdated}
              </span>
            )}
            <button
              type="button"
              onClick={() => void checkStackStatus()}
              disabled={isRefreshing}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
            {onLogout && (
              <button
                type="button"
                onClick={() => void onLogout()}
                disabled={isLoggingOut}
                className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isLoggingOut ? "Signing out..." : "Sign out"}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-10">
        {logoutError && (
          <div
            role="alert"
            className="mb-6 rounded-lg border border-rose-200 bg-rose-50 px-5 py-3 text-sm text-rose-800"
          >
            {logoutError}
          </div>
        )}
        <section className="mb-8 rounded-lg border border-blue-200 bg-blue-50 px-5 py-4 text-sm text-blue-900">
          <strong className="font-semibold">Phase 1 Foundation Status:</strong>{" "}
          Live connectivity checks proxied through Nginx using relative routes{" "}
          <code className="rounded bg-blue-100 px-1.5 py-0.5 font-mono text-xs">
            /api/health
          </code>{" "}
          and{" "}
          <code className="rounded bg-blue-100 px-1.5 py-0.5 font-mono text-xs">
            /api/ready
          </code>
          . Monitoring dashboard and incident tracking arrive in Phase 2.
        </section>

        <div className="grid gap-6 md:grid-cols-2">
          <StatusCard
            title="Backend API"
            endpoint="/api/health"
            status={apiStatus}
          />
          <StatusCard
            title="PostgreSQL Readiness"
            endpoint="/api/ready"
            status={dbStatus}
          />
        </div>
      </main>

      <footer className="mx-auto max-w-4xl px-6 py-6 text-center text-xs text-slate-400">
        DevGuards • ReleaseGuard Phase 1 (F1 Infrastructure)
      </footer>
    </div>
  );
}

function StatusCard({
  title,
  endpoint,
  status,
}: {
  title: string;
  endpoint: string;
  status: EndpointStatus;
}) {
  const badgeClasses =
    status.state === "ok"
      ? "bg-emerald-100 text-emerald-800 border-emerald-200"
      : status.state === "error"
      ? "bg-red-100 text-red-800 border-red-200"
      : "bg-slate-100 text-slate-700 border-slate-200";

  const dotClasses =
    status.state === "ok"
      ? "bg-emerald-500"
      : status.state === "error"
      ? "bg-red-500"
      : "bg-slate-400 animate-pulse";

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <p className="font-mono text-xs text-slate-500">{endpoint}</p>
        </div>
        <span
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${badgeClasses}`}
          role="status"
          aria-live="polite"
        >
          <span className={`h-2 w-2 rounded-full ${dotClasses}`} />
          {status.label}
        </span>
      </div>

      <p className="text-sm text-slate-700">{status.detail}</p>

      <dl className="mt-4 space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
        <div className="flex justify-between">
          <dt>HTTP Status</dt>
          <dd className="font-mono text-slate-700">
            {status.httpStatus !== null ? status.httpStatus : "No response"}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt>Server Timestamp</dt>
          <dd className="font-mono text-slate-700">
            {status.timestamp ?? "—"}
          </dd>
        </div>
      </dl>
    </article>
  );
}
