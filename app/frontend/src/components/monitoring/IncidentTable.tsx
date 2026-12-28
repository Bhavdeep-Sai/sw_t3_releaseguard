import type {
  IncidentRecord,
  MonitoredService,
} from "../../monitoring/monitoringApi";

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function IncidentTable({
  incidents,
  services,
}: {
  incidents: IncidentRecord[];
  services: MonitoredService[];
}) {
  const serviceNames = new Map(
    services.map((service) => [service.id, service.name])
  );

  if (incidents.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-6 py-8">
        <p className="font-semibold text-slate-900">No active incidents</p>
        <p className="mt-1 text-sm text-slate-500">
          No currently reported application failures.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="divide-y divide-slate-100">
        {incidents.map((incident) => (
          <article key={incident.id} className="px-5 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-slate-900">
                  {serviceNames.get(incident.serviceId) ?? incident.serviceId}
                </p>
                <p className="mt-1 text-sm text-rose-700">
                  {incident.triggerError || "Reported service failure"}
                </p>
              </div>
              <span
                className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                  incident.status === "ACTIVE"
                    ? "border-rose-200 bg-rose-50 text-rose-800"
                    : "border-emerald-200 bg-emerald-50 text-emerald-800"
                }`}
              >
                {incident.status}
              </span>
            </div>
            <dl className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
              <div>
                <dt className="font-medium text-slate-500">Started</dt>
                <dd>{formatTimestamp(incident.openedAt)}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-500">Recovered</dt>
                <dd>
                  {incident.closedAt
                    ? formatTimestamp(incident.closedAt)
                    : "Not recovered"}
                </dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
    </div>
  );
}
