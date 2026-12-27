import Link from 'next/link';
import { FREQ, prioLabel, prioRank } from '@/lib/tasks';
import { fmtDate } from '@/lib/format';
import { Avatar, Due, KeyLink, NotInstalled, StatusPill, TypeBadge } from '../../../ui';
import { spaceData } from '../data';
import { tx, L, sys } from '@/lib/tx';

export const dynamic = 'force-dynamic';

const SORTS: Record<string, string> = L({ rank: 'Rank', due: 'Finish-by date', updated: 'Updated date', created: 'Created date', priority: 'Priority', status: 'Item status' });

/** List (Jira): all items of the space as a table; search, sort, open. */
export default async function SpaceList(props: { params: Promise<{ key: string }>; searchParams: Promise<{ q?: string; sort?: string; done?: string; cat?: string; archive?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, cat, sp, items, P } = await spaceData(params.key, { archived: !!searchParams.archive });
  if (!cat.ok) return <NotInstalled />;
  const { data: rules } = await supabase.from('tm_recurrences').select('id, freq').eq('space_id', sp.id);
  const freq = Object.fromEntries((rules ?? []).map((r: any) => [r.id, FREQ.find((f) => f[0] === r.freq)?.[1] ?? r.freq]));
  const cats = Array.from(new Set([...(sp.categories ?? []), ...items.map((i) => i.category).filter((c): c is string => !!c)]));
  const ql = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const sort = SORTS[searchParams.sort ?? ''] ? searchParams.sort! : 'rank';
  const rows = items.filter((i) => (searchParams.done || searchParams.archive ? true : !i.resolved_at) && (!searchParams.cat || i.category === searchParams.cat) && (!ql || `${i.key} ${i.title}`.toLocaleLowerCase('tr-TR').includes(ql)))
    .sort((a, b) => sort === 'due' ? String(a.due_date ?? '9').localeCompare(String(b.due_date ?? '9')) : sort === 'updated' ? b.updated_at.localeCompare(a.updated_at) : sort === 'created' ? b.created_at.localeCompare(a.created_at) : sort === 'priority' ? prioRank(a.priority) - prioRank(b.priority) : sort === 'status' ? (cat.S[a.status]?.sort ?? 0) - (cat.S[b.status]?.sort ?? 0) : a.rank - b.rank);
  const base = `/app/tasks/s/${sp.key}/list`;
  return (
    <div className="min-w-0 px-4 py-4 sm:px-6">
      <form className="mb-3 flex flex-wrap items-center gap-2 text-[13px]">
        <input name="q" defaultValue={searchParams.q ?? ''} placeholder={tx('Search the list')} className="input w-56 !py-1.5" />
        <select name="sort" defaultValue={sort} className="input w-44 !py-1.5">{Object.entries(SORTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        {cats.length > 0 && <select name="cat" defaultValue={searchParams.cat ?? ''} className="input w-44 !py-1.5"><option value="">{tx('All categories')}</option>{cats.map((c) => <option key={c} value={c}>{sys(c)}</option>)}</select>}
        <label className="flex items-center gap-1.5"><input type="checkbox" name="done" value="1" defaultChecked={!!searchParams.done} />{tx('Show done items too')}</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" name="archive" value="1" defaultChecked={!!searchParams.archive} />{tx('Archive only')}</label>
        <button className="btn-ghost !py-1.5">{tx('Apply')}</button>
        <Link href={`/app/tasks/search?q=${encodeURIComponent(`space = ${sp.key} ORDER BY ${sort === 'rank' ? 'rank' : sort}`)}`} className="ml-auto text-gold">{tx('Open with TQL →')}</Link>
      </form>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="tbl min-w-[1100px]"><thead><tr><th>{tx('Item type')}</th><th>{tx('Key')}</th><th>{tx('Summary')}</th><th>{tx('Assigned to')}</th><th>{tx('Reporter')}</th><th>{tx('Category')}</th><th>{tx('Recurrence')}</th><th>{tx('Priority')}</th><th>{tx('Item status')}</th><th>{tx('Finish-by date')}</th><th>{tx('Created date')}</th></tr></thead>
          <tbody>{rows.map((i) => (
            <tr key={i.id}><td><TypeBadge t={i.type_code} /></td><td><KeyLink k={i.key} /></td><td><Link href={`/app/tasks/i/${i.key}`} className="hover:text-gold">{i.title}</Link></td>
              <td><span className="flex items-center gap-1.5"><Avatar name={P[i.assignee_id ?? ''] ?? null} size={20} /><span className="text-[12px]">{P[i.assignee_id ?? ''] ?? tx('Unassigned')}</span></span></td>
              <td className="text-[12px] text-muted">{P[i.reporter_id ?? ''] ?? '—'}</td><td className="text-[12px]">{i.category ? sys(i.category) : '—'}</td><td className="text-[12px] text-muted">{i.recurrence_id ? freq[i.recurrence_id] ?? '—' : '—'}</td><td className="text-[12px]">{prioLabel(i.priority)}</td><td><StatusPill s={cat.S[i.status]} /></td><td><Due i={i} /></td><td className="text-[12px] text-muted">{fmtDate(i.created_at)}</td></tr>))}</tbody></table>
      </div>
      <p className="mt-2 text-[12px] text-muted">{tx('{n} items', { n: rows.length })} · <Link href={base} className="underline">{tx('reset')}</Link></p>
    </div>
  );
}
