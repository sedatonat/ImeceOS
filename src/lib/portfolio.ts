import type { SupabaseClient } from '@supabase/supabase-js';
import { tx, L, uiLocale } from './tx';
import { todayIst } from './day';

/** Top Management board: all projects at a glance. Data is limited by RLS to what the user may see. */
export type ProjectRow = {
  id: string; job_no: string; name: string; active: boolean;
  budget: number; spent: number; usedPct: number | null;
  mrOpen: number; poWait: number; hkWait: number; ncrOpen: number; ncrLate: number;
  level: 'ok' | 'warn' | 'danger';
};
export type Waiting = { key: string; kind: string; label: string; sub: string; project: string; href: string; when: string | null };

const num = (v: any) => Number(v) || 0;

export async function portfolioData(s: SupabaseClient) {
  const today = todayIst();
  const [pr, bl, inv, mr, po, hk, ncr] = await Promise.all([
    s.from('projects').select('id, job_no, name, is_active').order('job_no'),
    s.from('budget_lines').select('project_id, original_amount, approved_changes, currency'),
    s.from('invoices').select('project_id, net_amount, status, currency'),
    s.from('mr').select('id, number, title, status, project_id, created_at').in('status', ['draft', 'waiting']),
    s.from('po').select('id, number, title, status, project_id, created_at').eq('status', 'waiting'),
    s.from('hakedis').select('id, period_no, created_at, po(number, project_id)').eq('status', 'waiting'),
    s.from('ncr').select('id, project_id, status, due_date').not('status', 'in', '(closed,void)'),
  ]);
  // The most used currency is taken as the basis so that mixed currencies are not summed.
  const cnt = new Map<string, number>();
  for (const b of bl.data ?? []) cnt.set(b.currency ?? '—', (cnt.get(b.currency ?? '—') ?? 0) + 1);
  const cur = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const projects = pr.data ?? [];
  const name = new Map(projects.map((p: any) => [p.id, p.job_no]));
  const rows: ProjectRow[] = projects.map((p: any) => {
    const budget = (bl.data ?? []).filter((b: any) => b.project_id === p.id && (b.currency ?? '—') === cur).reduce((a: number, b: any) => a + num(b.original_amount) + num(b.approved_changes), 0);
    const spent = (inv.data ?? []).filter((i: any) => i.project_id === p.id && (i.currency ?? '—') === cur && !['draft', 'rejected', 'void'].includes(i.status)).reduce((a: number, i: any) => a + num(i.net_amount), 0);
    const nc = (ncr.data ?? []).filter((n: any) => n.project_id === p.id);
    const ncrLate = nc.filter((n: any) => n.due_date && n.due_date < today).length;
    const usedPct = budget > 0 ? Math.round((spent / budget) * 100) : null;
    const level: ProjectRow['level'] = (usedPct != null && usedPct > 100) || ncrLate >= 3 ? 'danger' : (usedPct != null && usedPct > 90) || ncrLate > 0 ? 'warn' : 'ok';
    return {
      id: p.id, job_no: p.job_no, name: p.name, active: !!p.is_active, budget, spent, usedPct,
      mrOpen: (mr.data ?? []).filter((m: any) => m.project_id === p.id).length,
      poWait: (po.data ?? []).filter((m: any) => m.project_id === p.id).length,
      hkWait: (hk.data ?? []).filter((h: any) => h.po?.project_id === p.id).length,
      ncrOpen: nc.length, ncrLate, level,
    };
  });

  const waiting: Waiting[] = [
    ...(mr.data ?? []).filter((m: any) => m.status === 'waiting').map((m: any) => ({ key: `mr${m.id}`, kind: 'MR', label: m.number, sub: m.title, project: name.get(m.project_id) ?? '', href: `/app/requisitions/${m.id}`, when: m.created_at })),
    ...(po.data ?? []).map((m: any) => ({ key: `po${m.id}`, kind: 'PO', label: m.number, sub: m.title, project: name.get(m.project_id) ?? '', href: `/app/orders/${m.id}`, when: m.created_at })),
    ...(hk.data ?? []).map((h: any) => ({ key: `hk${h.id}`, kind: tx('Progress payment'), label: `${h.po?.number ?? ''} · #${h.period_no}`, sub: tx('Subcontractor payment'), project: name.get(h.po?.project_id) ?? '', href: '/app/cost/progress-payments', when: h.created_at })),
  ].sort((a, b) => String(a.when).localeCompare(String(b.when)));

  const act = rows.filter((r) => r.active);
  return {
    cur, rows, waiting,
    sum: {
      active: act.length, risky: act.filter((r) => r.level === 'warn').length, critical: act.filter((r) => r.level === 'danger').length,
      budget: act.reduce((a, r) => a + r.budget, 0), spent: act.reduce((a, r) => a + r.spent, 0),
      ncrOpen: act.reduce((a, r) => a + r.ncrOpen, 0), ncrLate: act.reduce((a, r) => a + r.ncrLate, 0),
    },
  };
}

/** Board money format: 1.2 bn · 3.4 M · 500 K */
export const money = (v: number, cur: string | null) => {
  const a = Math.abs(v); const c = cur ? ` ${cur}` : '';
  const f = (n: number, d: number) => n.toLocaleString(uiLocale(), { maximumFractionDigits: d });
  return (a >= 1e9 ? tx('{n} bn', { n: f(v / 1e9, 2) }) : a >= 1e6 ? tx('{n} M', { n: f(v / 1e6, 1) }) : a >= 1e3 ? tx('{n} K', { n: f(v / 1e3, 0) }) : f(v, 0)) + c;
};
export const LEVEL = L({ ok: { tone: 'ok', label: 'Healthy' }, warn: { tone: 'warn', label: 'At risk' }, danger: { tone: 'danger', label: 'Critical' } } as const);
