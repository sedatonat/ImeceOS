import { tx, sys } from '@/lib/tx';
import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Empty as KitEmpty, Antet, SDot } from '@/components/ui';

export const Pill = ({ p }: { p: { l: string; c: string } }) => <span className={`pill whitespace-nowrap ${p.c}`}>{p.l}</span>;

export function Flash({ sp }: { sp: { ok?: string; err?: string; warn?: string } }) {
  return (
    <>
      {sp.ok && <p className="mx-4 mt-4 sm:mx-6 rounded-lg border border-ok/50 bg-ok/10 px-3 py-2 text-[13px]">{sp.ok}</p>}
      {sp.warn && <p className="mx-4 mt-4 sm:mx-6 rounded-lg border border-warn/60 bg-warn/10 px-3 py-2 text-[13px]">{sp.warn}</p>}
      {sp.err && <p className="mx-4 mt-4 sm:mx-6 rounded-lg border border-danger/50 bg-danger/10 px-3 py-2 text-[13px]">{sp.err}</p>}
    </>
  );
}

export function Head({ kicker, title, sub, children }: { kicker: string; title: string; sub?: string; children?: React.ReactNode }) {
  return <Antet kicker={`Equipment · ${kicker}`} title={title} sub={sub} actions={children} />;
}

export function Kpi({ l, v, s, tone, href }: { l: string; v: React.ReactNode; s?: React.ReactNode; tone?: string; href?: string }) {
  const dot = /danger/.test(tone ?? '') ? 'danger' : /warn/.test(tone ?? '') ? 'warn' : /ok/.test(tone ?? '') ? 'ok' : 'gold';
  const body = <><p className="flex items-center gap-1.5 truncate text-[12px] text-muted"><SDot tone={dot} />{l}</p><p className={`mt-1 text-[24px] font-semibold leading-tight tabular-nums ${tone ?? ''}`}>{v}</p>{s && <p className="mt-1 line-clamp-2 text-[12px] text-muted">{s}</p>}</>;
  return href ? <Link href={href} className="card block p-4 transition hover:-translate-y-0.5 hover:border-layer/60">{body}</Link> : <div className="card p-4">{body}</div>;
}

export function Chips({ items, cur, param, base = '' }: { items: [string, string][]; cur: string; param: string; base?: string }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map(([k, l]) => <Link key={k} href={`${base}?${param}=${k}`} scroll={false} className={`rounded-full px-3 py-1.5 text-[13px] transition ${cur === k ? 'bg-ink font-medium text-canvas' : 'bg-surface-2 text-muted hover:text-ink'}`}>{l}</Link>)}
    </div>
  );
}

export const Empty = ({ t }: { t: string }) => <div className="rounded-xl border border-dashed border-border"><KitEmpty compact title={t} /></div>;

/** Avoid a blank error screen if the migration has not run. */
export const NotInstalled = () => (
  <div className="p-10 text-sm text-muted">{tx('The Plant & Equipment tables are not installed yet. Run:')} <code>supabase/migrations/0023_equipment.sql</code> {tx('(then for the demo:')} <code>seed_equipment.sql</code>).</div>
);

/** Shared queries */
export async function lookups(supabase: SupabaseClient) {
  const [pj, cl, vd, op] = await Promise.all([
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
    supabase.from('eq_classes').select('*').order('sort'),
    supabase.from('vendors').select('id, name, vendor_type').neq('status', 'candidate').order('name'),
    supabase.from('eq_operators').select('id, name, cert_expires, classes, is_active').eq('is_active', true).order('name'),
  ]);
  const projects = pj.data ?? [];
  // Display copies in the user's language; `raw` keeps the stored texts for the settings form.
  const classes = (cl.data ?? []).map((c: any) => ({ ...c, name: sys(c.name), checklist: (c.checklist ?? []).map((x: string) => sys(x)), raw: c }));
  return {
    ok: !cl.error, projects, classes, vendors: vd.data ?? [], operators: op.data ?? [],
    pj: Object.fromEntries(projects.map((p: any) => [p.id, p])) as Record<string, any>,
    cls: Object.fromEntries(classes.map((c: any) => [c.code, c])) as Record<string, any>,
    vn: Object.fromEntries((vd.data ?? []).map((v: any) => [v.id, v.name])) as Record<string, string>,
  };
}
export const pjName = (p?: any) => (p ? `${p.job_no} · ${p.name.replace(/\s*\(demo\)$/, '')}` : '—');

export const Field = ({ l, children, className }: { l: string; children: React.ReactNode; className?: string }) => (
  <label className={`block ${className ?? ''}`}><span className="label">{l}</span>{children}</label>
);
