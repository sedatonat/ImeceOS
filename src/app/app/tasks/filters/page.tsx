import { dbMessage } from '@/lib/db-message';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { TQL_EXAMPLES } from '@/lib/tasks';
import { loadPeople } from '@/lib/tasks-server';
import { deleteFilter, saveFilterV2, toggleStar } from '../actions';
import { Empty } from '../ui';
import { tx } from '@/lib/tx';
import DeleteButton from '@/components/DeleteButton';

export const dynamic = 'force-dynamic';

/** Filters (Jira): saved queries; starred ones show in the left panel. Default filters are ready for everyone. */
export default async function Filters(props: { searchParams: Promise<{ q?: string; ok?: string; err?: string; new?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const [{ data: fl }, { data: st }, { P }] = await Promise.all([
    supabase.from('tm_filters').select('*').order('name'),
    supabase.from('tm_stars').select('ref').eq('user_id', user.id).eq('kind', 'filter'),
    loadPeople(supabase),
  ]);
  const star = new Set((st ?? []).map((x: any) => x.ref));
  const ql = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const rows = (fl ?? []).filter((f: any) => !ql || f.name.toLocaleLowerCase('tr-TR').includes(ql));
  const defaults: [string, string][] = [
    [tx('My open items'), 'assignee = currentUser() AND statusCategory != Done ORDER BY due'], [tx('Reported by me'), 'reporter = currentUser() ORDER BY created DESC'],
    [tx('All items'), 'ORDER BY created DESC'], [tx('Open work items'), 'statusCategory != Done ORDER BY due'], [tx('Done items'), 'statusCategory = Done ORDER BY updated DESC'],
    [tx('Recently created'), 'created >= -7d ORDER BY created DESC'], [tx('Recently updated'), 'updated >= -7d ORDER BY updated DESC'], ...TQL_EXAMPLES.slice(1),
  ];
  return (
    <div className="min-w-0 px-4 py-5 sm:px-6">
      <div className="flex items-center gap-3"><h1 className="tracking-[-0.01em] me-auto text-[22px] font-semibold">{tx('Filters')}</h1><Link href="/app/tasks/filters?new=1" className="btn-gold">{tx('Create filter')}</Link></div>
      {searchParams.new && (
        <form action={saveFilterV2} className="card mt-4 grid max-w-3xl gap-3 p-4">
          <input type="hidden" name="back" value="/app/tasks/filters" />
          <label className="block"><span className="label">{tx('Name')} *</span><input name="name" required className="input" /></label>
          <label className="block"><span className="label">{tx('Query (TQL)')} *</span><input name="tql" required className="input font-mono text-[13px]" placeholder="space = IST01-PRC AND statusCategory != Done ORDER BY due" /></label>
          <label className="block"><span className="label">{tx('Description')}</span><input name="description" className="input" /></label>
          <div className="flex flex-wrap items-center gap-4 text-[13px]"><label className="flex items-center gap-1.5"><input type="checkbox" name="shared" />{tx('Share with organisation')}</label><label className="flex items-center gap-1.5"><input type="checkbox" name="star" defaultChecked />{tx('Star (show in the left panel)')}</label><span className="flex-1" /><Link href="/app/tasks/filters" className="btn-ghost">{tx('Cancel')}</Link><button className="btn-gold">{tx('Save')}</button></div>
        </form>)}
      <form className="mt-4"><input name="q" defaultValue={searchParams.q ?? ''} placeholder={tx('Search filters')} className="input w-64" /></form>
      <div className="mt-3 overflow-x-auto">
        {rows.length ? <table className="tbl min-w-[760px]"><thead><tr><th className="w-8" /><th>{tx('Name')}</th><th>{tx('Owned by')}</th><th>{tx('Viewers')}</th><th>{tx('Query')}</th><th /></tr></thead>
          <tbody>{rows.map((f: any) => (
            <tr key={f.id}>
              <td><form action={toggleStar}><input type="hidden" name="kind" value="filter" /><input type="hidden" name="ref" value={f.id} /><input type="hidden" name="back" value="/app/tasks/filters" /><button className={star.has(f.id) ? 'text-gold' : 'text-muted hover:text-ink'} title={star.has(f.id) ? tx('Remove star') : tx('Star')}>{star.has(f.id) ? '★' : '☆'}</button></form></td>
              <td><Link href={`/app/tasks/search?filter=${f.id}`} className="font-medium text-gold">{dbMessage(f.name)}</Link>{f.description && <span className="block text-[11px] text-muted">{dbMessage(f.description)}</span>}</td>
              <td className="text-[13px]">{P[f.owner_id] ?? '—'}</td><td className="text-[13px]">{f.shared ? tx('My organisation') : tx('Private')}</td>
              <td className="max-w-md truncate font-mono text-[12px] text-muted">{f.tql}</td>
              <td className="text-end">{f.owner_id === user.id && <form action={deleteFilter}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value="/app/tasks/filters" /><DeleteButton what={f.name} className="text-[12px] text-muted underline">{tx('delete')}</DeleteButton></form>}</td></tr>))}</tbody></table>
          : <Empty t={tx('No saved filters. Write a query on the search page and choose “Save filter”.')} />}
      </div>
      <h2 className="mt-8 text-[16px] font-semibold">{tx('Default filters')}</h2>
      <ul className="mt-2 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">{defaults.map(([l, q]) => <li key={l}><Link href={`/app/tasks/search?q=${encodeURIComponent(q)}`} className="block rounded-md border border-border px-3 py-2 text-[13px] hover:border-layer/60">{l}<span className="block truncate font-mono text-[11px] text-muted">{q}</span></Link></li>)}</ul>
    </div>
  );
}
