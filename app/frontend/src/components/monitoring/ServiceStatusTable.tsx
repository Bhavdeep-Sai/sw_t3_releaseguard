import type { MonitoredService } from "../../monitoring/monitoringApi";

function formatTimestamp(value: string | null): string {
  if (!value) return "Not checked";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function statusClasses(status: MonitoredService["currentStatus"]): string {
  if (status === "Healthy") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (status === "Unhealthy") {
    return "border-rose-200 bg-rose-50 text-rose-800";
  }
  return "border-slate-200 bg-slate-100 text-slate-700";
}

export function ServiceStatusTable({
  services,
}: {
  services: MonitoredService[];
}) {
  if (services.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
        <p className="font-semibold text-slate-900">No monitored services</p>
        <p className="mt-1 text-sm text-slate-500">
          The monitoring API returned no configured services.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-3 font-semibold">Service</th>
              <th className="px-5 py-3 font-semibold">Health</th>
              <th className="px-5 py-3 font-semibold">Response</th>
              <th className="px-5 py-3 font-semibold">Last checked</th>
              <th className="px-5 py-3 font-semibold">Latest result</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {services.map((service) => (
              <tr key={service.id} className="align-middle">
                <td className="px-5 py-4">
                  <p className="font-semibold text-slate-900">{service.name}</p>
                </td>
                <td className="px-5 py-4">
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClasses(service.currentStatus)}`}
                    role="status"
                  >
                    {service.currentStatus}
                  </span>
                </td>
                <td className="px-5 py-4 text-sm text-slate-700">
                  {service.lastLatencyMs !== null
                    ? `${service.lastLatencyMs} ms`
                    : "—"}
                </td>
                <td className="px-5 py-4 text-sm text-slate-600">
                  {formatTimestamp(service.lastCheckedAt)}
                </td>
                <td className="px-5 py-4 text-sm text-slate-700">
                  {service.lastHttpStatus !== null
                    ? `HTTP ${service.lastHttpStatus}`
                    : service.lastError || "No result"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
