interface SummaryCardProps {
  label: string;
  value: number;
  tone: "slate" | "emerald" | "rose" | "amber";
}

const toneClasses = {
  slate: "border-slate-200 bg-white text-slate-900",
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-950",
  rose: "border-rose-200 bg-rose-50 text-rose-950",
  amber: "border-amber-200 bg-amber-50 text-amber-950",
};

export function SummaryCard({ label, value, tone }: SummaryCardProps) {
  return (
    <article
      className={`rounded-xl border p-5 shadow-sm ${toneClasses[tone]}`}
      aria-label={`${label}: ${value}`}
    >
      <p className="text-sm font-medium text-slate-600">{label}</p>
      <p className="mt-2 text-3xl font-bold tracking-tight">{value}</p>
    </article>
  );
}
