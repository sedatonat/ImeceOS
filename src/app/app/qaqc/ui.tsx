import { tx } from '@/lib/tx';
import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Empty as KitEmpty, HeadActions, Pill, Antet } from '@/components/ui';
import { PUNCH_CAT, POINT } from '@/lib/qaqc';

export function Flash({ sp }: { sp: { ok?: string; err?: string; warn?: string } }) {
  return (
    <>
      {sp.ok && <p className="mx-4 mt-4 rounded-lg border border-ok/50 bg-ok/10 px-3 py-2 text-[13px] sm:mx-6">{sp.ok}</p>}
      {sp.warn && <p className="mx-4 mt-4 rounded-lg border border-warn/60 bg-warn/10 px-3 py-2 text-[13px] sm:mx-6">{sp.warn}</p>}
      {sp.err && <p className="mx-4 mt-4 rounded-lg border border-danger/50 bg-danger/10 px-3 py-2 text-[13px] sm:mx-6">{sp.err}</p>}
    </>
  );
}

export function Head({ kicker, title, sub, children }: { kicker: string; title: React.ReactNode; sub?: string; children?: React.ReactNode }) {
  return <Antet kicker={`QA / QC · ${kicker}`} title={title} sub={sub} actions={children} />;
}

export function Chips({ items, cur, href }: { items: [string, string, number?][]; cur: string; href: (k: string) => string }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map(([k, l, n]) => <Link key={k} href={href(k)} scroll={false} className={`rounded-lg px-3 py-1.5 text-[13px] transition ${cur === k ? 'bg-ink font-medium text-canvas' : 'bg-surface-2 text-muted hover:text-ink'}`}>{l}{n !== undefined && <span className="ms-1 tabular-nums opacity-70">{n}</span>}</Link>)}
    </div>
  );
}

export const Empty = ({ t, text, action }: { t: string; text?: string; action?: React.ReactNode }) => <div className="rounded-xl border border-dashed border-border"><KitEmpty compact title={t} text={text} action={action} /></div>;

export const NotInstalled = () => (
  <div className="p-10 text-sm text-muted">{tx('QA/QC tables are not installed yet:')}{' '}<code>supabase/migrations/0028_qaqc.sql</code>{' '}{tx('must be run (for demo, afterwards')}{' '}<code>seed_qaqc.sql</code>).</div>
);

/** H / W / R / S / P rozeti */
export const Point = ({ v }: { v?: string | null }) => { const p = POINT[v ?? '-'] ?? POINT['-']; return <span title={p.desc} className={`inline-flex h-6 w-6 items-center justify-center rounded-md border text-[11px] font-bold ${p.c}`}>{p.l}</span>; };
export const Cat = ({ c }: { c: string }) => <span title={PUNCH_CAT[c]?.desc} className={`pill font-bold ${PUNCH_CAT[c]?.c ?? ''}`}>{c}</span>;
export const T = ({ m, k }: { m: Record<string, { l: string; tone: any }>; k?: string | null }) => (k && m[k] ? <Pill tone={m[k].tone}>{m[k].l}</Pill> : <Pill>{k ?? '—'}</Pill>);

export const F = ({ l, children, className }: { l: string; children: React.ReactNode; className?: string }) => (
  <label className={`block ${className ?? ''}`}><span className="label">{l}</span>{children}</label>
);

/** Shared queries: project, company, location, person. */
export async function lookups(supabase: SupabaseClient) {
  const [pj, vd, lc, pr, sy] = await Promise.all([
    supabase.from('projects').select('id, job_no, name, is_active').order('job_no'),
    supabase.from('vendors').select('id, name, vendor_type').neq('status', 'candidate').order('name'),
    supabase.from('site_locations').select('id, project_id, parent_id, code, name, kind, qr_token').order('code'),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').order('first_name'),
    supabase.from('qc_systems').select('id, project_id, parent_id, code, name, kind, location_ids, status').order('code'),
  ]);
  const people = (pr.data ?? []).map((p: any) => ({ id: p.id, name: [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email }));
  return {
    ok: !sy.error,
    projects: (pj.data ?? []).filter((p: any) => p.is_active), vendors: vd.data ?? [], locations: lc.data ?? [], people, systems: sy.data ?? [],
    pj: Object.fromEntries((pj.data ?? []).map((p: any) => [p.id, p])) as Record<string, any>,
    vn: Object.fromEntries((vd.data ?? []).map((v: any) => [v.id, v.name])) as Record<string, string>,
    loc: Object.fromEntries((lc.data ?? []).map((l: any) => [l.id, l])) as Record<string, any>,
    who: Object.fromEntries(people.map((p) => [p.id, p.name])) as Record<string, string>,
    sys: Object.fromEntries((sy.data ?? []).map((s: any) => [s.id, s])) as Record<string, any>,
  };
}

/** Everything that belongs to one system: the system with its sub-systems, and the places they cover down to the rooms. */
export function systemScope(L: { systems: any[]; locations: any[] }, id: string) {
  const systems = L.systems.filter((s) => s.id === id || s.parent_id === id), places = new Set<string>(systems.flatMap((s) => s.location_ids ?? []));
  for (let n = -1; n !== places.size; ) { n = places.size; for (const l of L.locations) if (l.parent_id && places.has(l.parent_id)) places.add(l.id); }
  const ids = new Set(systems.map((s) => s.id));
  return { name: systems.find((s) => s.id === id)?.name as string | undefined, has: (r: { system_id?: string | null; location_id?: string | null }) => (!!r.system_id && ids.has(r.system_id)) || (!!r.location_id && places.has(r.location_id)) };
}

/** Location select: grouped by project, indented in code order. */
export function LocSelect({ locations, projects, name = 'location_id', value, required }: { locations: any[]; projects: any[]; name?: string; value?: string | null; required?: boolean }) {
  const depth = (l: any, by: Record<string, any>) => { let d = 0, p = l.parent_id; while (p && by[p] && d < 5) { d++; p = by[p].parent_id; } return d; };
  const by = Object.fromEntries(locations.map((l) => [l.id, l]));
  return (
    <select name={name} defaultValue={value ?? ''} required={required} className="input">
      <option value="">{tx('— select location —')}</option>
      {projects.map((p) => (
        <optgroup key={p.id} label={`${p.job_no} · ${p.name}`}>
          {locations.filter((l) => l.project_id === p.id).map((l) => <option key={l.id} value={l.id}>{'  '.repeat(depth(l, by))}{l.code} · {l.name}</option>)}
        </optgroup>))}
    </select>
  );
}
export const VendorSelect = ({ vendors, name = 'vendor_id', value, types }: { vendors: any[]; name?: string; value?: string | null; types?: string[] }) => (
  <select name={name} defaultValue={value ?? ''} className="input"><option value="">—</option>{vendors.filter((v) => !types || types.includes(v.vendor_type)).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
);
export const PersonSelect = ({ people, name, value }: { people: { id: string; name: string }[]; name: string; value?: string | null }) => (
  <select name={name} defaultValue={value ?? ''} className="input"><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
);

/** Lokasyonu kapsayan en dar alt sistem. */
export function systemOf(systems: any[], locations: Record<string, any>, locId?: string | null) {
  if (!locId) return null;
  let cur: string | null = locId; const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const hit = systems.filter((s) => (s.location_ids ?? []).includes(cur)).sort((a, b) => (b.parent_id ? 1 : 0) - (a.parent_id ? 1 : 0))[0];
    if (hit) return hit;
    cur = locations[cur]?.parent_id ?? null;
  }
  return null;
}
