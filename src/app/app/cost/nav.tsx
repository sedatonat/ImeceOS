import type { ReactNode } from 'react';
import { pctText } from '@/lib/format';
import { tx, uiLocale } from '@/lib/tx';

/** Project picker + page-specific filters (GET form). */
export type CurSel = { cur: string; projectCur: string; companyCur: string; pb: string; kur?: string };
export function ProjectBar({ projects, pid, children, keep, cur }: { projects: { id: string; job_no: string; name: string }[]; pid: string; children?: ReactNode; keep?: Record<string, string | undefined>; cur?: CurSel }) {
  return (
    <form className="flex flex-wrap items-center gap-2">
      <select name="p" defaultValue={pid} className="input !w-72">{projects.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
      {cur && <select name="pb" defaultValue={cur.pb} className="input !w-52" title={tx('Reporting currency (C-17)')}><option value="proje">{tx('Project currency · {projectCur}', { projectCur: cur.projectCur })}</option><option value="firma">{tx('Company reporting · {companyCur}', { companyCur: cur.companyCur })}</option><option value="TRY">TRY</option></select>}
      {cur?.kur && <select name="kur" defaultValue={cur.kur} className="input !w-52" title={tx('Rate used to convert closed period and monthly snapshot figures (C-20)')}><option value="guncel">{tx('Past period · today\'s rate')}</option><option value="donem">{tx('Past period · period-end rate')}</option></select>}
      {Object.entries(keep ?? {}).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
      {children}
      <button className="btn-ghost">{tx('Show')}</button>
    </form>
  );
}

/** "What is this screen for?" disclosure (U-12). */
export function Help({ children }: { children: ReactNode }) {
  return (
    <details className="text-[12px] text-muted">
      <summary className="cursor-pointer select-none hover:text-ink">{tx('What is this screen for?')}</summary>
      <div className="mt-2 max-w-4xl space-y-1.5 rounded-xl border border-border bg-surface-2/50 p-3 leading-relaxed">{children}</div>
    </details>
  );
}

export const N0 = (v?: number | null) => (v === null || v === undefined || !isFinite(v) ? '—' : Math.round(v).toLocaleString(uiLocale()));
export const Nz = (v?: number | null) => (!v || Math.abs(v) < 0.5 ? '—' : N0(v));
export const P0 = (v?: number | null) => (v === null || v === undefined || !isFinite(v) ? '—' : pctText((v * 100).toLocaleString(uiLocale(), { maximumFractionDigits: 0 })));
