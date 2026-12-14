import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireActive } from '@/lib/session';
import type { Space } from '@/lib/tasks';
import { BOARD_TABS, CARD_COLORS, CARD_FIELDS, HIDE_DONE, SWIMLANES, WEEKDAYS } from '@/lib/tasks';
import { canEditBoard, loadBoard, loadCatalog, loadPeople } from '@/lib/tasks-server';
import { saveBoard } from '../../../../actions';
import { Flash, NotInstalled } from '../../../../ui';
import { ColumnsEditor, RowsEditor } from './Editors';
import { tx, sys } from '@/lib/tx';

export const dynamic = 'force-dynamic';

/** Board settings (Jira): Details · Working days · Estimation · Columns · Swimlanes · Card colours · Card layout · Quick filters. */
export default async function BoardSettings({ params, searchParams }: { params: { key: string }; searchParams: { tab?: string; ok?: string; err?: string } }) {
  const { supabase, user, profile } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const { data: space } = await supabase.from('tm_spaces').select('*').eq('key', decodeURIComponent(params.key).toUpperCase()).maybeSingle();
  if (!space) notFound();
  const sp = space as Space;
  const b = await loadBoard(supabase, sp.id);
  if (!b) return <div className="p-10 text-sm text-muted">{tx('Board tables are not installed yet:')} <code>0027_tasks_boards.sql</code>.</div>;
  const tab = BOARD_TABS.some((t) => t[0] === searchParams.tab) ? searchParams.tab! : 'details';
  const [can, { P, people }, { data: cnt }] = await Promise.all([
    canEditBoard(supabase, b, sp, user.id, profile.role),
    loadPeople(supabase),
    supabase.from('tm_items').select('status').eq('space_id', sp.id).is('archived_at', null).limit(20000),
  ]);
  const ro = !can;
  const here = `/app/tasks/s/${sp.key}/board/settings?tab=${tab}`;
  const n = (code: string) => (cnt ?? []).filter((x: any) => x.status === code).length;
  const Save = () => (can ? <button className="btn-gold mt-4">{tx('Save')}</button> : <p className="mt-4 text-[12px] text-muted">{tx('Read-only: board settings are changed by a board admin, space lead or site admin.')}</p>);

  return (
    <div className="flex min-h-[calc(100vh-49px)] min-w-0">
      <nav className="w-56 shrink-0 border-r border-border bg-side/40 p-3 text-[13px]">
        <Link href={`/app/tasks/s/${sp.key}`} className="flex items-center gap-2 font-semibold hover:text-gold"><ArrowLeft size={14} />{tx('Board settings')}</Link>
        <p className="mb-3 mt-2 truncate px-1 text-[12px] text-muted">{b.name}</p>
        {BOARD_TABS.map(([k, l]) => <Link key={k} href={`/app/tasks/s/${sp.key}/board/settings?tab=${k}`} className={`mb-0.5 block rounded-md px-2 py-1.5 ${tab === k ? 'bg-gold text-on-gold' : 'hover:bg-surface'}`}>{l}</Link>)}
      </nav>
      <div className="min-w-0 flex-1 px-6 py-5">
        <p className="text-[12px] text-muted"><Link href="/app/tasks/spaces" className="hover:text-ink">{tx('Spaces')}</Link> / <Link href={`/app/tasks/s/${sp.key}`} className="hover:text-ink">{sp.name}</Link></p>
        <h1 className="mt-1 text-[22px] font-semibold">{tx('{name} settings', { name: b.name })}</h1>
        <Flash sp={searchParams} />
        <form action={saveBoard} className="mt-4 max-w-5xl">
          <input type="hidden" name="id" value={b.id} /><input type="hidden" name="tab" value={tab} /><input type="hidden" name="back" value={here} />

          {tab === 'details' && <>
            <h2 className="text-[17px] font-semibold">{tx('General settings')}</h2>
            <div className="mt-3 grid max-w-lg gap-3">
              <label className="block"><span className="label">{tx('Board name')} *</span><input name="name" defaultValue={b.name} disabled={ro} className="input" /></label>
              <div><span className="label">{tx('Admins')} *</span>
                <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-border p-2 text-[13px]">{people.map((p) => <label key={p.id} className="flex items-center gap-2"><input type="checkbox" name="admins" value={p.id} defaultChecked={b.admins.includes(p.id)} disabled={ro} />{p.name}</label>)}</div></div>
              <p className="text-[13px]"><span className="label">{tx('Located in')}</span>{sp.key} · {sys(sp.name)}</p>
            </div>
            <h2 className="mt-6 text-[17px] font-semibold">{tx('Board filter')}</h2>
            <p className="mt-1 text-[13px] text-muted">{tx('The query (TQL) that decides which items show on the board. It can cover one or more spaces:')} <code>space IN (IST01-PRC, IST01-SITE)</code>.</p>
            <textarea name="filter" defaultValue={b.filter} rows={2} disabled={ro} className="input mt-2 max-w-3xl font-mono text-[13px]" />
            {!/\bspace\b/i.test(b.filter) && <p className="mt-2 max-w-3xl rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-[13px]">{tx('The filter has no space: items in all spaces are scanned and the board slows down. Add to the query:')} <code>space = {sp.key}</code></p>}
            <p className="mt-2 text-[12px]"><Link className="text-gold" href={`/app/tasks/search?q=${encodeURIComponent(b.filter)}`}>{tx('Open the query in item search →')}</Link></p>
          </>}

          {tab === 'working-days' && <>
            <h2 className="text-[17px] font-semibold">{tx('Board working days')}</h2>
            <p className="mt-1 text-[13px] text-muted">{tx('Time zone, standard working days and holidays. Used in reports and duration calculations.')}</p>
            <label className="mt-3 block max-w-xs"><span className="label">{tx('Time zone')}</span><select name="tz" defaultValue={b.working_days.tz} disabled={ro} className="input">{['Europe/Istanbul', 'Europe/Moscow', 'Asia/Dubai', 'Asia/Baku', 'Asia/Almaty', 'Europe/Berlin', 'Europe/London', 'UTC'].map((z) => <option key={z}>{z}</option>)}</select></label>
            <p className="label mt-4">{tx('Standard working days')}</p>
            <div className="grid max-w-xs grid-cols-2 gap-1 text-[13px]">{WEEKDAYS.map(([d, l]) => <label key={d} className="flex items-center gap-2"><input type="checkbox" name="days" value={d} defaultChecked={b.working_days.days.includes(Number(d))} disabled={ro} />{l}</label>)}</div>
            <label className="mt-4 block max-w-md"><span className="label">{tx('Non-working days (YYYY-MM-DD, space or comma separated)')}</span><textarea name="off" rows={3} defaultValue={b.working_days.off.join(' ')} disabled={ro} className="input font-mono text-[13px]" /></label>
          </>}

          {tab === 'estimation' && <>
            <h2 className="text-[17px] font-semibold">{tx('Estimation')}</h2>
            <p className="mt-1 text-[13px] text-muted">{tx('How item size is estimated. Reports sum this value instead of the item count.')}</p>
            <select name="estimation" defaultValue={b.estimation} disabled={ro} className="input mt-3 w-72"><option value="none">{tx('None (item count)')}</option><option value="time">{tx('Time (hours · original estimate)')}</option></select>
          </>}

          {tab === 'columns' && <>
            <h2 className="text-[17px] font-semibold">{tx('Columns and statuses')}</h2>
            <p className="mt-1 text-[13px] text-muted">{tx('Columns and statuses define how items move on the board. Statuses come from the workflow; only an admin adds new ones in the workflow editor.')}</p>
            <div className="mt-4"><ColumnsEditor initial={b.columns} constraint={b.constraint_type} readOnly={ro}
              statuses={cat.statuses.map((s) => ({ code: s.code, name: s.name, category: s.category, count: n(s.code) }))} /></div>
            <label className="mt-4 block max-w-xs"><span className="label">{tx('Drop done items from the board')}</span><select name="hide_done_days" defaultValue={b.hide_done_days} disabled={ro} className="input">{HIDE_DONE.map(([d, l]) => <option key={d} value={d}>{l}</option>)}</select></label>
          </>}

          {tab === 'swimlanes' && <>
            <h2 className="text-[17px] font-semibold">{tx('Swimlanes')}</h2>
            <p className="mt-1 text-[13px] text-muted">{tx('Splits items into horizontal lanes on the board. Applies to everyone; users can override it in their own view with “Group by”.')}</p>
            <div className="mt-3 max-w-xl space-y-1.5 text-[13px]">{SWIMLANES.map(([k, l, d]) => <label key={k} className="flex items-start gap-2"><input type="radio" name="swimlane" value={k} defaultChecked={b.swimlane === k} disabled={ro} className="mt-1" /><span><span className="font-medium">{l}</span><span className="block text-[12px] text-muted">{d}</span></span></label>)}</div>
            <p className="label mt-5">{tx('Query swimlanes (when the method is “Query”)')}</p>
            <RowsEditor name="swimlane_queries" initial={b.swimlane_queries} cols={[['name', tx('Name'), tx('Urgent')], ['tql', 'TQL', 'priority = highest']]} readOnly={ro} />
          </>}

          {tab === 'card-colors' && <>
            <h2 className="text-[17px] font-semibold">{tx('Card colours')}</h2>
            <p className="mt-1 text-[13px] text-muted">{tx('The left edge of the card is coloured by the chosen criterion.')}</p>
            <select name="card_color" defaultValue={b.card_color} disabled={ro} className="input mt-3 w-72">{CARD_COLORS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <p className="label mt-5">{tx('Query colours (when the method is “Query”; first match wins)')}</p>
            <RowsEditor name="card_colors" initial={b.card_colors} cols={[['color', tx('Colour'), ''], ['tql', 'TQL', 'due < now()']]} readOnly={ro} />
          </>}

          {tab === 'card-layout' && <>
            <h2 className="text-[17px] font-semibold">{tx('Card layout')}</h2>
            <p className="mt-1 text-[13px] text-muted">{tx('Summary, work type, key and assignee always show on the card. Choose at most three extra fields.')}</p>
            <div className="mt-3 grid max-w-md grid-cols-2 gap-1 text-[13px]">{CARD_FIELDS.map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" name="card_fields" value={k} defaultChecked={b.card_fields.includes(k)} disabled={ro} />{l}</label>)}</div>
            <label className="mt-5 flex items-center gap-2 text-[13px]"><input type="checkbox" name="days_in_column" defaultChecked={b.days_in_column} disabled={ro} /><span><span className="font-medium">{tx('Days in column')}</span><span className="block text-[12px] text-muted">{tx('Shows with dots how many days the item has been in this column, so slow items stand out.')}</span></span></label>
          </>}

          {tab === 'quick-filters' && <>
            <h2 className="text-[17px] font-semibold">{tx('Quick filters')}</h2>
            <p className="mt-1 text-[13px] text-muted">{tx("Ready filters shown in the board's “Filter” menu. Selected ones are combined with AND. Example:")} <code>assignee = currentUser()</code>, <code>updated &gt;= -1d</code>, <code>due &lt; now()</code>.</p>
            <div className="mt-3"><RowsEditor name="quick_filters" initial={b.quick_filters.map((q) => ({ name: q.name, tql: q.tql, description: q.description ?? '' }))} cols={[['name', tx('Name'), tx('Overdue count')], ['tql', 'TQL', 'due < now()'], ['description', tx('Description'), '']]} readOnly={ro} /></div>
          </>}

          <Save />
        </form>
        <p className="mt-8 text-[11px] text-muted">{tx('Admins:')} {b.admins.map((a) => P[a] ?? a).join(', ') || '—'}</p>
      </div>
    </div>
  );
}
