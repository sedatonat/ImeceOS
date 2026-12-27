import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, FilterChips, Pill, StatusTabs } from '@/components/ui';
import { requireActive, displayName } from '@/lib/session';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';

/**
 * Segregation-of-duties report (M73): users who hold two permissions that should not sit with one person.
 * The database function sod_conflicts() decides; it returns nothing without the core.sod.view right.
 * Administrators hold every right by design, so they are listed on their own tab.
 */
export default async function Sod(props: { searchParams: Promise<{ all?: string; durum?: string; q?: string; p?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: can }, { data: rows }, { data: people }, { data: projects }] = await Promise.all([
    supabase.rpc('has_perm', { p_org: org, p_key: 'core.sod.view' }),
    supabase.rpc('sod_conflicts', { p_org: org }),
    supabase.from('profiles').select('id, first_name, last_name, email'),
    supabase.from('projects').select('id, job_no, name'),
  ]);
  const cur = searchParams.durum ?? 'people';
  const q = (searchParams.q ?? '').trim().toLowerCase();
  const nm = (id: string) => { const p = (people ?? []).find((x: any) => x.id === id); return p ? displayName(p as any) : id; };
  const pj = (id?: string | null) => (projects ?? []).find((x: any) => x.id === id);
  const all = ((rows ?? []) as any[]).map((r) => ({ ...r, name: nm(r.user_id), prj: pj(r.project_id) }));
  const list = all.filter((r) => (cur === 'all' ? true : cur === 'admins' ? r.is_admin : !r.is_admin))
    .filter((r) => !searchParams.p || (searchParams.p === 'org' ? !r.project_id : r.project_id === searchParams.p))
    .filter((r) => !q || `${r.name} ${tx(r.reason)} ${r.perm_a} ${r.perm_b}`.toLowerCase().includes(q));
  const byUser = new Map<string, number>();
  for (const r of all.filter((x) => !x.is_admin)) byUser.set(r.user_id, (byUser.get(r.user_id) ?? 0) + 1);
  const keep = (o: Record<string, string | undefined>) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ ...searchParams, ...o })) if (v) u.set(k, v as string); return `/app/red-flags/sod?${u.toString()}`; };
  const chips = [q && { label: `“${q}”`, href: keep({ q: undefined }) }, searchParams.p && { label: searchParams.p === 'org' ? tx('Whole organisation') : `${tx('Project')}: ${pj(searchParams.p)?.job_no ?? ''}`, href: keep({ p: undefined }) }].filter(Boolean) as { label: string; href: string }[];
  return (
    <div>
      <PageHead title={tx('Segregation of duties')} kicker={tx('Users who hold two rights that should be split between people')}>
        <Link href="/app/red-flags" className="btn-ghost">{tx('Red-flag board')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        {!can ? <Empty title={tx('You do not have the right to see this report')} text={tx('Ask an administrator for the segregation-of-duties view right.')} /> : (<>
          <StatusTabs cur={cur} href={(k) => keep({ durum: k })} tabs={[
            { k: 'people', l: tx('Conflicts'), n: all.filter((r) => !r.is_admin).length, tone: all.some((r) => !r.is_admin) ? 'danger' : 'ok' },
            { k: 'admins', l: tx('Administrators'), n: all.filter((r) => r.is_admin).length },
            { k: 'all', l: tx('All'), n: all.length }]} />
          <form className="flex flex-wrap items-center gap-2"><input type="hidden" name="durum" value={cur} />
            <input name="q" defaultValue={searchParams.q ?? ''} placeholder={tx('Search person or right')} className="input max-w-sm" />
            <select name="p" defaultValue={searchParams.p ?? ''} className="input !w-56"><option value="">{tx('Any scope')}</option><option value="org">{tx('Whole organisation')}</option>{(projects ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
            <button className="btn-ghost">{tx('Filter')}</button></form>
          <FilterChips chips={chips} clear={`/app/red-flags/sod?durum=${cur}`} />
          {!list.length ? <Empty compact icon={CheckCircle2} title={tx('No conflicts')} text={tx('Nobody holds a conflicting pair of rights.')} /> : (
            <div className="card overflow-x-auto p-2">
              <table className="tbl min-w-full"><thead><tr><th>{tx('Person')}</th><th>{tx('Conflict')}</th><th>{tx('Right A')}</th><th>{tx('Right B')}</th><th>{tx('Scope')}</th><th className="text-end">{tx('Conflicts held')}</th></tr></thead>
                <tbody>{firstRows(list, searchParams).map((r, i) => (
                  <tr key={r.user_id + r.rule_code + (r.project_id ?? '') + i}>
                    <td className="text-[13px]">{r.name}{r.is_admin && <span className="ms-1"><Pill tone="muted" dot={false}>{tx('Administrator')}</Pill></span>}</td>
                    <td className="text-[12px]">{tx(r.reason)}</td>
                    <td className="font-mono text-[11px]">{r.perm_a}</td><td className="font-mono text-[11px]">{r.perm_b}</td>
                    <td className="text-[12px]">{r.prj ? `${r.prj.job_no}` : tx('Whole organisation')}</td>
                    <td className="text-end font-mono text-[12px]">{r.is_admin ? '—' : byUser.get(r.user_id)}</td>
                  </tr>))}</tbody></table><MoreRows of={list.length} />
            </div>)}
          <p className="text-[11px] text-muted">{tx('Based on the rights as granted today, including person-level grants and project scopes. A project row appears only when the conflict is not already organisation-wide.')}</p>
        </>)}
      </div>
    </div>
  );
}
