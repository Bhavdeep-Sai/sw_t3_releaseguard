import { useCallback, useEffect, useRef, useState } from "react";
import type { AuthUser } from "./auth/authApi";
import { IncidentTable } from "./components/monitoring/IncidentTable";
import { ServiceStatusTable } from "./components/monitoring/ServiceStatusTable";
import { SummaryCard } from "./components/monitoring/SummaryCard";
import {
  fetchMonitoringStatus,
  MonitoringApiError,
  type MonitoringStatus,
} from "./monitoring/monitoringApi";

interface AppProps {
  user?: AuthUser | null;
  onLogout?: () => Promise<void> | void;
  isLoggingOut?: boolean;
  logoutError?: string;
  onSessionExpired?: () => void;
}

export default function App({
  user,
  onLogout,
  isLoggingOut = false,
  logoutError = "",
  onSessionExpired,
}: AppProps = {}) {
  const [status, setStatus] = useState<MonitoringStatus | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [requestError, setRequestError] = useState("");
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const requestInFlight = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);

  const refreshStatus = useCallback(async () => {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setIsRefreshing(true);
    const controller = new AbortController();
    controllerRef.current = controller;

    try {
      const nextStatus = await fetchMonitoringStatus(controller.signal);
      setStatus(nextStatus);
      setRequestError("");
      setLastUpdated(new Date());
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (
        error instanceof MonitoringApiError &&
        error.code === "SESSION_EXPIRED"
      ) {
        onSessionExpired?.();
        return;
      }
      setRequestError(
        error instanceof MonitoringApiError
          ? error.message
          : "Could not refresh monitoring information."
      );
    } finally {
      setIsRefreshing(false);
      setIsInitialLoading(false);
      requestInFlight.current = false;
      controllerRef.current = null;
    }
  }, [onSessionExpired]);

  useEffect(() => {
    void refreshStatus();
    const interval = window.setInterval(() => {
      void refreshStatus();
    }, 10000);
    return () => {
      window.clearInterval(interval);
      controllerRef.current?.abort();
    };
  }, [refreshStatus]);

  const summary = status?.summary;
  const activeIncidents = status?.incidents.active ?? [];
  const recentIncidents = status?.incidents.recentlyResolved ?? [];
  const hasStaleData = Boolean(status && requestError);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              ReleaseGuard
            </h1>
            <p className="text-sm text-slate-500">Deploy. Monitor. Recover.</p>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            {user && (
              <span className="hidden text-xs text-slate-600 sm:inline">
                Signed in as{" "}
                <strong className="font-semibold text-slate-900">
                  {user.name}
                </strong>
              </span>
            )}
            <button
              type="button"
              onClick={() => void refreshStatus()}
              disabled={isRefreshing}
              className="rounded-md bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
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

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {logoutError && (
          <div
            role="alert"
            className="mb-6 rounded-lg border border-rose-200 bg-rose-50 px-5 py-3 text-sm text-rose-800"
          >
            {logoutError}
          </div>
        )}

        {isInitialLoading && (
          <div
            role="status"
            className="mb-6 flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-700"
          >
            <span
              aria-hidden="true"
              className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600"
            />
            Loading application status...
          </div>
        )}

        {requestError && (
          <div
            role="alert"
            className="mb-6 rounded-lg border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-900"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold">
                  {hasStaleData
                    ? "Live status could not be verified"
                    : "Monitoring API unavailable"}
                </p>
                <p className="mt-1">{requestError}</p>
                {hasStaleData && (
                  <p className="mt-1 text-xs text-rose-700">
                    The values below are stale data from the last successful
                    response.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void refreshStatus()}
                disabled={isRefreshing}
                className="rounded-md border border-rose-300 bg-white px-3 py-1.5 font-semibold text-rose-800 disabled:opacity-60"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {status && (
          <>
            <section
              aria-label="Monitoring summary"
              className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5"
            >
              <SummaryCard
                label="Total services"
                value={summary?.totalServices ?? 0}
                tone="slate"
              />
              <SummaryCard
                label="Healthy"
                value={summary?.healthyServices ?? 0}
                tone="emerald"
              />
              <SummaryCard
                label="Unhealthy"
                value={summary?.unhealthyServices ?? 0}
                tone="rose"
              />
              <SummaryCard
                label="Unknown"
                value={summary?.unknownServices ?? 0}
                tone="slate"
              />
              <SummaryCard
                label="Active incidents"
                value={summary?.activeIncidents ?? 0}
                tone="amber"
              />
            </section>

            <section className="mt-8" aria-labelledby="services-heading">
              <div className="mb-3 flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600">
                    Applications
                  </p>
                  <h2
                    id="services-heading"
                    className="mt-1 text-lg font-bold text-slate-900"
                  >
                    Service health
                  </h2>
                </div>
                {lastUpdated && (
                  <p className="text-right text-xs text-slate-500">
                    Verified{" "}
                    <time dateTime={lastUpdated.toISOString()}>
                      {lastUpdated.toLocaleTimeString()}
                    </time>
                  </p>
                )}
              </div>
              <ServiceStatusTable services={status.services} />
            </section>

            <section className="mt-8" aria-labelledby="incidents-heading">
              <div className="mb-3">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600">
                  Incident response
                </p>
                <h2
                  id="incidents-heading"
                  className="mt-1 text-lg font-bold text-slate-900"
                >
                  Incidents
                </h2>
              </div>
              <IncidentTable
                incidents={[
                  ...activeIncidents,
                  ...recentIncidents,
                ]}
                services={status.services}
              />
            </section>
          </>
        )}
      </main>

      <footer className="mx-auto max-w-6xl px-4 py-6 text-xs text-slate-400 sm:px-6">
        DevGuards · ReleaseGuard
      </footer>
    </div>
  );
}
