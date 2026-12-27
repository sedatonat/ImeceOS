import { dbMessage } from '@/lib/db-message';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import type { Item, Space } from '@/lib/tasks';
import { TQL_EXAMPLES, TQL_FIELDS, isLate, parseTql, prioLabel, runTql } from '@/lib/tasks';
import { loadCatalog, loadPeople } from '@/lib/tasks-server';
import { deleteFilter, saveFilterV2 } from '../actions';
import { Avatar, Due, Empty, KeyLink, NotInstalled, StatusPill, TypeBadge } from '../ui';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { fmtDay } from '@/lib/format';
import DeleteButton from '@/components/DeleteButton';

export const dynamic = 'force-dynamic';

/** Query (TQL, the Jira JQL counterpart) + saved filters. The list view is fed from here too. */
export default async function Search(props: { searchParams: Promise<{ all?: string; q?: string; text?: string; filter?: string; ok?: string; err?: string; csv?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const { data: fsel } = searchParams.filter ? await supabase.from('tm_filters').select('*').eq('id', searchParams.filter).maybeSingle() : { data: null as any };
  const q = searchParams.q ?? fsel?.tql ?? (searchParams.text ? `text ~ "${searchParams.text.replace(/"/g, '')}" ORDER BY updated DESC` : 'statusCategory != Done ORDER BY due');
  const tql = parseTql(q);
  const [{ data: its }, { data: sp }, { P }, { data: flt }] = await Promise.all([
    supabase.from('tm_items').select('*').is('archived_at', null).order('created_at', { ascending: false }).limit(5000),
    supabase.from('tm_spaces').select('*'),
    loadPeople(supabase),
    supabase.from('tm_filters').select('*').order('name'),
  ]);
  const items = (its ?? []) as Item[];
  const spaces = Object.fromEntries(((sp ?? []) as Space[]).map((s) => [s.id, s]));
  const needRec = tql.clauses.some((c) => ['wps', 'cc', 'record'].includes(c.f));
  const recs: Record<string, any[]> = {};
  if (needRec) {
    const { data: rl } = await supabase.from('tm_record_links').select('item_id, record_type, record_ref').limit(20000);
    for (const r of rl ?? []) (recs[r.item_id] ??= []).push(r);
  }
  const rows = tql.error ? [] : runTql(items, tql, { me: user.id, spaces, statuses: cat.S, people: P, records: recs, keyOf: Object.fromEntries(items.map((i) => [i.id, i.key])) });
  const shown = rows.slice(0, 500);

  return (
    <div className="min-w-0">
      <div className="antet bg-canvas border-b border-border px-4 py-4 sm:px-6">
        <p className="text-[12px] text-muted"><Link href="/app/tasks/filters" className="hover:text-ink">{tx('Filters')}</Link> /</p>
        <h1 className="tracking-[-0.01em] mt-1 text-[22px] font-semibold">{fsel?.name ?? tx('All items')}</h1>
        <p className="mt-1 max-w-4xl text-[12px] text-muted">{tx('TQL (Jira JQL counterpart):')} <code>{tx('field operator value')}</code>, <code>AND</code>, <code>ORDER BY</code>. {tx('Fields:')} {TQL_FIELDS.join(', ')}. {tx('Functions:')} currentUser(), now(), endOfWeek(), -7d.</p>
      </div>
      <div className="space-y-4 p-4 sm:p-6">
        <form className="flex flex-wrap gap-2">
          <input name="q" defaultValue={q} className="input min-w-[320px] flex-1 font-mono text-[13px]" aria-label={tx('TQL query')} />
          <button className="btn-gold">{tx('Search')}</button>
        </form>
        {tql.error && <p className="rounded-lg border border-danger/50 bg-danger/10 px-3 py-2 text-[13px]">{tql.error}</p>}
        <div className="flex flex-wrap gap-1.5 text-[12px]">
          {TQL_EXAMPLES.map(([l, x]) => <Link key={l} href={`?q=${encodeURIComponent(x)}`} className="btn-ghost !px-3 !py-1 !text-[12px]">{l}</Link>)}
          {(flt ?? []).map((f: any) => <span key={f.id} className="inline-flex items-center gap-1"><Link href={`?q=${encodeURIComponent(f.tql)}`} className="btn-ghost !px-3 !py-1 !text-[12px] !border-gold/60">★ {dbMessage(f.name)}{f.shared ? ` · ${tx('shared')}` : ''}</Link>
            {f.owner_id === user.id && <form action={deleteFilter}><input type="hidden" name="id" value={f.id} /><DeleteButton what={dbMessage(f.name)} label={tx('Delete')} className="text-[11px] text-muted">✕</DeleteButton></form>}</span>)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-muted">{tx('{n} tasks', { n: rows.length })}{rows.length > shown.length ? ` · ${tx('showing the first {n}', { n: shown.length })}` : ''}</p>
          <form action={saveFilterV2} className="flex flex-wrap items-center gap-2"><input type="hidden" name="tql" value={q} /><input type="hidden" name="back" value={`/app/tasks/search?q=${encodeURIComponent(q)}`} /><input type="hidden" name="star" value="on" /><input name="name" placeholder={tx('Filter name')} className="input w-44" /><label className="flex items-center gap-1 text-[12px] text-muted"><input type="checkbox" name="shared" /> {tx('share')}</label><button className="btn-ghost !py-1.5">{tx('Save filter')}</button></form>
        </div>
        {shown.length ? (
          <div className="card overflow-x-auto"><table className="tbl min-w-[900px]">
            <thead><tr><th>{tx('Item type')}</th><th>{tx('Key')}</th><th>{tx('Summary')}</th><th>{tx('Status')}</th><th>{tx('Assigned to')}</th><th>{tx('Priority')}</th><th>{tx('Due')}</th><th>{tx('Space')}</th><th>{tx('Last updated')}</th></tr></thead>
            <tbody>{firstRows(shown, searchParams).map((i) => (
              <tr key={i.id} className={isLate(i) ? 'bg-danger/5' : ''}>
                <td><TypeBadge t={i.type_code} /></td><td><KeyLink k={i.key} /></td>
                <td><Link href={`/app/tasks/i/${i.key}`} className="hover:text-gold">{i.title}</Link>{i.labels.length > 0 && <span className="ms-1 text-[11px] text-muted">{i.labels.join(' · ')}</span>}</td>
                <td><StatusPill s={cat.S[i.status]} /></td>
                <td><span className="inline-flex items-center gap-1.5"><Avatar name={P[i.assignee_id ?? '']} size={20} /><span className="text-[12px]">{P[i.assignee_id ?? ''] ?? '—'}</span></span></td>
                <td className="text-[12px]">{prioLabel(i.priority)}</td><td><Due i={i} /></td>
                <td><Link href={`/app/tasks/s/${spaces[i.space_id]?.key}`} className="font-mono text-[12px] text-muted hover:text-gold">{spaces[i.space_id]?.key}</Link></td>
                <td className="text-[12px] text-muted">{fmtDay(i.updated_at)}</td>
              </tr>))}</tbody></table><MoreRows of={shown.length} /></div>
        ) : !tql.error && <Empty t={tx('No tasks match the query.')} />}
      </div>
    </div>
  );
}
