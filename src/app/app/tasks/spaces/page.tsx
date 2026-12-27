import Link from 'next/link';
import { requireActive } from '@/lib/session';
import type { Space } from '@/lib/tasks';
import { DEPTS, SPACE_CAT, deptLabel, todayTR } from '@/lib/tasks';
import { loadCatalog, loadCompanies, loadPeople } from '@/lib/tasks-server';
import { createSpace, toggleStar } from '../actions';
import { Empty, Field, NotInstalled } from '../ui';
import { tx, sys } from '@/lib/tx';
import { fetchAll } from '@/lib/fetch-all';

export const dynamic = 'force-dynamic';

/** Spaces (Jira): project × department (T-06). Central space: department code (PRC); project space: <jobno>-<department> (IST01-PRC). */
export default async function Spaces(props: { searchParams: Promise<{ ok?: string; err?: string; q?: string; company?: string; new?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const [{ data: sp }, { data: it }, { data: pj }, { data: tm }, { P, people }, companies] = await Promise.all([
    supabase.from('tm_spaces').select('*').order('key'),
    fetchAll(() => supabase.from('tm_items').select('space_id, status, due_date, resolved_at').is('resolved_at', null)),
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
    supabase.from('teams').select('code, name').order('code'),
    loadPeople(supabase),
    loadCompanies(supabase),
  ]);
  const { data: st } = await supabase.from('tm_stars').select('ref').eq('user_id', user.id).eq('kind', 'space');
  const starred = new Set((st ?? []).map((x: any) => x.ref));
  const ql = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const t = todayTR();
  const spaces = (sp ?? []) as Space[];
  const PJ = Object.fromEntries((pj ?? []).map((p: any) => [p.id, p]));
  const stat = (id: string) => { const x = (it ?? []).filter((i: any) => i.space_id === id); return { open: x.length, late: x.filter((i: any) => i.due_date && i.due_date < t).length, prog: x.filter((i: any) => cat.S[i.status]?.category === 'IN_PROGRESS').length }; };
  const rows = spaces.filter((s) => !s.archived_at && (!searchParams.company || s.company_id === searchParams.company) && (!ql || `${s.key} ${s.name}`.toLocaleLowerCase('tr-TR').includes(ql)))
    .sort((a, b) => Number(starred.has(b.key)) - Number(starred.has(a.key)) || a.key.localeCompare(b.key));
  const qs = new URLSearchParams(Object.entries({ q: searchParams.q, company: searchParams.company }).filter((x): x is [string, string] => !!x[1])).toString();
  const here = `/app/tasks/spaces${qs ? `?${qs}` : ''}`;
  // Each group company is its own block; companies without a visible space are left out.
  const C = Object.fromEntries(companies.map((c) => [c.id, c.name]));
  const groups = [...companies.map((c) => c.id), null].map((id) => ({ id, name: id ? C[id] : tx('Without a company'), rows: rows.filter((s) => (s.company_id && C[s.company_id] ? s.company_id : null) === id) })).filter((g) => g.rows.length);

  return (
    <div className="min-w-0 px-4 py-5 sm:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="tracking-[-0.01em] me-auto text-[22px] font-semibold">{tx('Spaces')}</h1>
        <Link href="/app/tasks/spaces?new=1" className="btn-gold">{tx('Create space')}</Link>
      </div>
      <form className="mt-4 flex flex-wrap gap-2"><input name="q" defaultValue={searchParams.q ?? ''} placeholder={tx('Search spaces')} className="input w-64" />{companies.length > 1 && <select name="company" defaultValue={searchParams.company ?? ''} className="input w-auto"><option value="">{tx('All companies')}</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}<button className="btn-ghost">{tx('Search')}</button></form>
      <p className="mt-3 text-[13px] text-muted">{tx('{n} spaces', { n: rows.length })}</p>
      <div className={`mt-2 grid grid-cols-1 gap-6 ${searchParams.new ? 'xl:grid-cols-[minmax(0,1fr)_360px]' : ''}`}>
        <div className="min-w-0">
          {rows.length ? <div className="card overflow-x-auto"><table className="tbl min-w-[760px]"><thead><tr><th className="w-8" /><th>{tx('Name')}</th><th>{tx('Key')}</th><th>{tx('Category')}</th><th>{tx('Project')}</th><th>{tx('Department')}</th><th>{tx('Team lead')}</th><th className="text-end">{tx('Open')}</th><th className="text-end">{tx('Overdue count')}</th></tr></thead>
            {groups.map((g) => <tbody key={g.id ?? '-'}>{companies.length > 1 && <tr><th colSpan={9} scope="rowgroup" className="!text-ink">{g.name} <span className="font-normal text-muted">· {tx('{n} spaces', { n: g.rows.length })}</span></th></tr>}{g.rows.map((s) => { const x = stat(s.id); return (
              <tr key={s.id}>
                <td><form action={toggleStar}><input type="hidden" name="kind" value="space" /><input type="hidden" name="ref" value={s.key} /><input type="hidden" name="back" value={here} /><button title={starred.has(s.key) ? tx('Remove star') : tx('Star')} className={starred.has(s.key) ? 'text-gold' : 'text-muted hover:text-ink'}>{starred.has(s.key) ? '★' : '☆'}</button></form></td>
                <td><Link href={`/app/tasks/s/${s.key}`} className="font-medium hover:text-gold">{sys(s.name)}</Link></td><td className="font-mono text-[12px]">{s.key}</td>
                <td>{SPACE_CAT.find((c) => c[0] === s.category)?.[1]}</td><td className="text-muted">{s.project_id ? PJ[s.project_id]?.job_no ?? '—' : '—'}</td><td>{deptLabel(s.department)}</td><td className="text-muted">{P[s.lead_id ?? ''] ?? '—'}</td>
                <td className="text-end">{x.open}</td><td className={`text-end ${x.late ? 'text-danger' : ''}`}>{x.late}</td></tr>); })}</tbody>)}</table></div> : <Empty t={tx('No space found.')} />}
        </div>
        {searchParams.new && <form action={createSpace} className="card h-fit space-y-3 p-4">
          <p className="font-semibold">{tx('Create space')}</p>
          <Field l={tx('Project (empty means central)')}><select name="project_id" className="input"><option value="">{tx('— Central —')}</option>{(pj ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
          {companies.length > 1 && <Field l={tx('Company (empty: from the project, otherwise yours)')}><select name="company_id" className="input"><option value="">{tx('Automatic')}</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
          <Field l={`${tx('Department')} *`}><select name="department" className="input">{DEPTS.map(([k, l]) => <option key={k} value={k}>{k} · {l}</option>)}</select></Field>
          <Field l={tx('Key (empty for automatic: <jobno>-<department>)')}><input name="key" className="input font-mono uppercase" placeholder="IST01-PRC" /></Field>
          <Field l={`${tx('Name')} *`}><input name="name" className="input" placeholder={tx('Istanbul · Procurement')} /></Field>
          <Field l={tx('Team lead')}><select name="lead_id" className="input"><option value="">{tx('Me')}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field l={tx('Team (for approval and assignment, optional)')}><select name="team_code" className="input"><option value="">—</option>{(tm ?? []).map((x: any) => <option key={x.code} value={x.code}>{x.code} · {x.name}</option>)}</select></Field>
          <Field l={tx('Category')}><select name="category" className="input"><option value="">{tx('Automatic (project team if it has a project)')}</option>{SPACE_CAT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field l={tx('Description')}><textarea name="description" rows={2} className="input" /></Field>
          <button className="btn-gold w-full">{tx('Create new')}</button>
          <Link href="/app/tasks/spaces" className="block text-center text-[12px] text-muted underline">{tx('Cancel')}</Link>
        </form>}
      </div>
    </div>
  );
}
