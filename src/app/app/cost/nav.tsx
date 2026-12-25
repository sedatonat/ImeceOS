import Link from 'next/link';
import type { ReactNode } from 'react';
import { pctText } from '@/lib/format';
import { tx, L as labels, uiLocale } from '@/lib/tx';

const L: [string, string][] = labels([
  ['/app/cost/general', 'Overview'], ['/app/cost', 'Cost report'], ['/app/cost/budget', 'Budget'], ['/app/cost/forecast', 'Forecast value'],
  ['/app/cost/changes', 'Changes'], ['/app/cost/contracts', 'Contracts'], ['/app/cost/client-payments', 'Client progress payment'],
  ['/app/cost/progress-payments', 'Subcontractor progress payments'], ['/app/cost/final-accounts', 'Final accounts'], ['/app/cost/invoices', 'Invoices · 3-way match'], ['/app/cost/payments', 'Payments'], ['/app/cost/direct', 'Direct cost'],
  ['/app/cost/earned-value', 'Earned value'], ['/app/cost/percentages', 'Which percentage?'], ['/app/cost/cvr', 'CVR · period'], ['/app/cost/cash-flow', 'Cash flow'], ['/app/cost/cash-weeks', 'Weekly cash'], ['/app/cost/cheques', 'Cheques and notes'],
]);
/** Cost module sub-navigation: underlined tabs, scrolls horizontally on phones. Project selection (?p=) is kept between tabs. */
export function CostNav({ at, p, pb, kur }: { at: string; p?: string; pb?: string; kur?: string }) {
  const q = (h: string) => { const u = new URLSearchParams(); if (p) u.set('p', p); if (pb && pb !== 'proje') u.set('pb', pb); if (kur) u.set('kur', kur); const s = u.toString(); return s ? `${h}?${s}` : h; };
  return (
    <nav className="tabrow gap-1 border-b border-border px-4 sm:px-6">
      {L.map(([h, l]) => <Link key={h} href={q(h)} className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-[13px] transition ${at === h ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}
    </nav>
  );
}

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
