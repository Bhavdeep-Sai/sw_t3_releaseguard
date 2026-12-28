import type { ReactNode } from "react";

export function ReleaseGuardMark({ compact = false }: { compact?: boolean }) {
  return (
    <a
      href="/"
      aria-label="ReleaseGuard home"
      className={`inline-flex items-center gap-3 ${compact ? "text-white" : "text-slate-950"}`}
    >
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white shadow-lg shadow-indigo-950/15">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-6 w-6"
          fill="none"
        >
          <path
            d="M12 2.75 19 5.5v5.75c0 4.55-2.85 8.15-7 10-4.15-1.85-7-5.45-7-10V5.5l7-2.75Z"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path
            d="m8.8 12.15 2.05 2.05 4.45-4.45"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="text-[17px] font-semibold tracking-tight">
        Release<span className={compact ? "text-indigo-300" : "text-indigo-600"}>Guard</span>
      </span>
    </a>
  );
}

export function AuthPageLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth-page min-h-screen bg-[#f7f8fc] text-slate-900 lg:flex lg:h-screen lg:overflow-hidden">
      <section className="auth-showcase relative hidden h-screen overflow-hidden bg-[#10172b] px-10 py-7 text-white lg:flex lg:w-[48%] lg:flex-col xl:px-14">
        <div className="auth-grid absolute inset-0 opacity-30" aria-hidden="true" />
        <div
          className="pointer-events-none absolute -left-44 top-1/4 h-[32rem] w-[32rem] rounded-full bg-indigo-500/20 blur-[100px]"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -right-32 bottom-[-8rem] h-[28rem] w-[28rem] rounded-full bg-sky-400/10 blur-[100px]"
          aria-hidden="true"
        />

        <div className="relative z-10">
          <ReleaseGuardMark compact />
        </div>

        <div className="relative z-10 my-auto max-w-xl py-4">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-xs font-medium text-slate-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_10px_2px_rgba(52,211,153,0.4)]" />
            Confidence for every release
          </div>
          <h1 className="max-w-lg text-4xl font-semibold leading-[1.1] tracking-[-0.04em] xl:text-[2.75rem]">
            Ship with confidence.
            <span className="mt-1 block bg-gradient-to-r from-indigo-300 via-sky-200 to-cyan-200 bg-clip-text text-transparent">
              Recover with clarity.
            </span>
          </h1>
          <p className="mt-3 max-w-md text-sm leading-6 text-slate-400">
            A clearer view of your deployments, service health, and the next
            right step when something goes wrong.
          </p>

          <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.045] p-4 shadow-2xl shadow-black/10 backdrop-blur-sm">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-slate-500">
                  A steadier release cycle
                </p>
                <p className="mt-0.5 text-sm font-medium text-slate-200">
                  One clear workflow
                </p>
              </div>
              <span className="inline-flex items-center gap-2 rounded-full border border-indigo-300/15 bg-indigo-300/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-200">
                Deploy · Monitor · Recover
              </span>
            </div>
            <div className="mt-3 space-y-2">
              <WorkflowStep
                number="01"
                title="Deploy with a known release"
                detail="Keep the path to your previous version clear."
              />
              <WorkflowStep
                number="02"
                title="Monitor service health"
                detail="See meaningful signals without constant checking."
              />
              <WorkflowStep
                number="03"
                title="Recover with context"
                detail="Give the next operator a reliable place to start."
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-400">
            <Benefit>Deployment visibility</Benefit>
            <Benefit>Health at a glance</Benefit>
            <Benefit>Recovery guidance</Benefit>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-500">
          <span>Deploy. Monitor. Recover.</span>
          <span>Built for teams that ship.</span>
        </div>
      </section>

      <section className="flex min-h-screen w-full flex-col px-5 py-3 sm:px-8 lg:h-screen lg:min-h-0 lg:w-[52%] lg:overflow-hidden lg:px-12 xl:px-20">
        <div className="flex items-center justify-between lg:hidden">
          <ReleaseGuardMark />
          <span className="text-xs font-medium tracking-wide text-slate-500">
            DEPLOY. MONITOR. RECOVER.
          </span>
        </div>
        <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-2">
          {children}
        </div>
        <footer className="mx-auto w-full max-w-[440px] text-center text-xs text-slate-400">
          © {new Date().getFullYear()} ReleaseGuard · DevGuards
        </footer>
      </section>
    </main>
  );
}

function WorkflowStep({
  number,
  title,
  detail,
}: {
  number: string;
  title: string;
  detail: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-white/[0.07] bg-black/10 px-3 py-2">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-indigo-300/15 bg-indigo-300/10 font-mono text-[10px] font-semibold text-indigo-200">
        {number}
      </span>
      <div>
        <p className="text-sm font-medium text-slate-200">{title}</p>
        <p className="mt-0.5 text-xs leading-5 text-slate-500">{detail}</p>
      </div>
    </div>
  );
}

function Benefit({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg
        aria-hidden="true"
        className="h-3.5 w-3.5 text-indigo-300"
        viewBox="0 0 16 16"
        fill="none"
      >
        <path
          d="m3.5 8.2 2.8 2.8 6.2-6.2"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {children}
    </span>
  );
}
