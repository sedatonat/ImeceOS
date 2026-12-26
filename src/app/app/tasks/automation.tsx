import { MoreFields, Select } from '@/components/ui';
import Link from 'next/link';
import DateField from '@/components/DateField';
import { requireActive } from '@/lib/session';
import type { Item, Space } from '@/lib/tasks';
import { FREQ, PRIORITY, WEEKDAYS, addDays, freqText, todayTR } from '@/lib/tasks';
import { loadCatalog, loadPeople } from '@/lib/tasks-server';
import { recurrenceRunNow, recurrenceToggle, saveRecurrence } from './actions';
import { Empty, ExtraFields, Field, KeyLink, NotInstalled, StatusPill } from './ui';
import { tx, sys } from '@/lib/tx';
import { istDay } from '@/lib/day';
import { pctText } from '@/lib/format';

/** Recurring tasks: recurrence is a property of a task, not a status (instead of separate statuses and automations).
  *  When due, a rule opens a task (cron /api/cron/tasks). Compliance = share of the last 8 weeks' tasks closed on time. */
export default async function Automation({ searchParams, spaceId, base, canEdit = true, categories = [] }: { searchParams: { ok?: string; err?: string; id?: string }; spaceId?: string; base: string; canEdit?: boolean; categories?: string[] }) {
  const { supabase } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const from = addDays(todayTR(), -56);
  const [{ data: rr }, { data: sp }, { P, people }, { data: its }] = await Promise.all([
    (spaceId ? supabase.from('tm_recurrences').select('*').eq('space_id', spaceId) : supabase.from('tm_recurrences').select('*')).order('title'),
    supabase.from('tm_spaces').select('id, key, name, categories').is('archived_at', null).order('key'),
    loadPeople(supabase),
    supabase.from('tm_items').select('id, key, recurrence_id, status, resolution, resolved_at, due_date, start_date').not('recurrence_id', 'is', null).gte('start_date', from).order('start_date', { ascending: false }).limit(10000),
  ]);
  const SP = Object.fromEntries(((sp ?? []) as Space[]).map((s) => [s.id, s]));
  const SPC = Object.fromEntries(((sp ?? []) as Space[]).map((s) => [s.id, s.categories ?? []]));
  const runs = (its ?? []) as Item[];
  const comp = (id: string) => {
    const x = runs.filter((i) => i.recurrence_id === id && i.due_date && i.due_date < todayTR());
    const ok = x.filter((i) => i.resolution === 'done' && i.resolved_at && istDay(i.resolved_at) <= (i.due_date ?? '')).length;
    return { n: x.length, ok, pct: x.length ? Math.round((ok / x.length) * 100) : null, last: runs.find((i) => i.recurrence_id === id) };
  };
  const cur: any = (rr ?? []).find((r: any) => r.id === searchParams.id);

  return (
    <div className="min-w-0">
      <h2 className="text-[17px] font-semibold">{tx('Automation · recurring tasks')}</h2>
      <p className="mt-1 max-w-3xl text-[13px] text-muted">{tx('When due, each rule opens a card in the Recurring column with its fields, checklist and subtasks. Waiting copies return to that column at 07:00 and 18:00, and finished ones go to the archive at 23:00.')}</p>
      <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          {(rr ?? []).length ? <div className="card overflow-x-auto"><table className="tbl min-w-[760px]"><thead><tr><th>{tx('Rule')}</th><th>{tx('Frequency')}</th><th>{tx('Space')}</th><th>{tx('Assigned to')}</th><th>{tx('Last task')}</th><th className="text-end">{tx('Compliance · 8 weeks')}</th><th /></tr></thead>
            <tbody>{(rr ?? []).map((r: any) => { const c = comp(r.id); return (
              <tr key={r.id} className={r.active ? '' : 'opacity-50'}>
                <td><Link href={`${base}${base.includes('?') ? '&' : '?'}id=${r.id}`} className="hover:text-gold">{r.title}</Link>{r.checklist?.length ? <span className="ms-1 text-[11px] text-muted">· {tx('{n} checklist items', { n: r.checklist.length })}</span> : null}<span className="block text-[11px] text-muted">{r.mode === 'on_complete' ? tx('New one on completion') : tx('By calendar')}</span></td>
                <td className="text-[12px]">{freqText(r)}</td>
                <td><span className="font-mono text-[12px]">{SP[r.space_id]?.key}</span></td>
                <td className="text-[12px]">{P[r.assignee_id] ?? '—'}</td>
                <td>{c.last ? <span className="inline-flex items-center gap-1.5"><KeyLink k={c.last.key} /><StatusPill s={cat.S[c.last.status]} /></span> : <span className="text-[12px] text-muted">—</span>}</td>
                <td className="min-w-[140px] text-end text-[12px]">{c.pct == null ? '—' : <>{pctText(c.pct)} <span className="text-muted">({c.ok}/{c.n})</span><div className="mt-1 h-1.5 rounded bg-surface-2"><div className={`h-1.5 rounded ${c.pct >= 90 ? 'bg-ok' : c.pct >= 75 ? 'bg-warn' : 'bg-danger'}`} style={{ width: `${c.pct}%` }} /></div></>}</td>
                <td className="whitespace-nowrap text-end">
                  {canEdit && <><form action={recurrenceRunNow} className="inline"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={base} /><button className="text-[11px] text-gold underline">{tx('open now')}</button></form>{' '}
                  <form action={recurrenceToggle} className="inline"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={base} /><input type="hidden" name="active" value={r.active ? '0' : '1'} /><button className="text-[11px] text-muted underline">{r.active ? tx('stop') : tx('start')}</button></form></>}
                </td>
              </tr>); })}</tbody></table></div> : <Empty t={tx('No recurrence rules.')} />}
        </div>
        {canEdit ? <form action={saveRecurrence} className="card h-fit space-y-3 p-4">
          <p className="font-semibold">{cur ? tx('Edit rule') : tx('New rule')}</p>
          {cur && <input type="hidden" name="id" value={cur.id} />}<input type="hidden" name="back" value={base} />
          <Field l={`${tx('Space')} *`}><Select name="space_id" defaultValue={cur?.space_id ?? spaceId ?? ''} required className="input"><option value="">{tx('Choose…')}</option>{(sp ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.key} · {sys(s.name)}</option>)}</Select></Field>
          <Field l={`${tx('Title')} *`}><input name="title" defaultValue={cur?.title ?? ''} required className="input" placeholder={tx('Weekly procurement status report')} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field l={tx('Item type')}><select name="type_code" defaultValue={cur?.type_code ?? 'TSK'} className="input">{cat.types.filter((t) => t.level === 0).map((t) => <option key={t.code} value={t.code}>{t.code} · {t.name}</option>)}</select></Field>
            <Field l={tx('Assigned to')}><Select name="assignee_id" defaultValue={cur?.assignee_id ?? ''} className="input"><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            <Field l={tx('Frequency')}><select name="freq" defaultValue={cur?.freq ?? 'daily'} className="input">{FREQ.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field l={tx('Time of day')}><input name="at_time" defaultValue={cur?.at_time ?? '08:00'} className="input" /></Field>
          </div>
          <div><span className="label">{tx('Days (daily / weekly)')}</span><div className="flex flex-wrap gap-2 text-[13px]">{WEEKDAYS.map(([k, l]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name="wd" value={k} defaultChecked={(cur?.weekdays ?? '12345').includes(k)} />{l}</label>)}</div></div>
          <div className="grid grid-cols-2 gap-2">
            <Field l={tx('Due (days after opening)')}><input name="due_days" type="number" min={0} defaultValue={cur?.due_days ?? 0} className="input" /></Field>
            <Field l={tx('Mode')}><select name="mode" defaultValue={cur?.mode ?? 'on_schedule'} className="input"><option value="on_schedule">{tx('By calendar')}</option><option value="on_complete">{tx('New one on completion')}</option></select></Field>
          </div>
          <label className="flex items-start gap-2 text-[13px]"><input type="checkbox" name="replace_old" defaultChecked={cur?.replace_old ?? false} className="mt-0.5" /><span>{tx('A new copy replaces the open one')}<span className="block text-[12px] text-muted">{tx('For daily routines: yesterday\'s copy is closed as skipped, so they do not pile up.')}</span></span></label>
          <Field l={tx('First day (required for yearly)')}><DateField name="start_on" defaultValue={cur?.start_on ?? ''} className="input" /></Field>
          <MoreFields what={[tx('Priority'), tx('Subtasks (one per line)'), tx('Checklist (one per line)'), tx('Description (purpose, method, evidence)')].join(', ')}>
            <Field l={tx('Priority')}><Select name="priority" defaultValue={cur?.priority ?? 'normal'} className="input">{PRIORITY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field l={tx('Subtasks (one per line)')}><textarea name="subtasks" rows={3} defaultValue={(cur?.subtasks ?? []).join('\n')} className="input" /></Field>
            <Field l={tx('Checklist (one per line)')}><textarea name="checklist" rows={4} defaultValue={(cur?.checklist ?? []).join('\n')} className="input" /></Field>
            <Field l={tx('Description (purpose, method, evidence)')}><textarea name="description" rows={3} defaultValue={cur?.description ?? ''} className="input" /></Field>
          </MoreFields>
          <ExtraFields key={cur?.id ?? 'new'} v={cur} categories={cur ? SPC[cur.space_id] ?? [] : categories} people={people} />
          <button className="btn-gold w-full">{cur ? tx('Save') : tx('Add rule')}</button>
          {cur && <Link href={base} className="block text-center text-[12px] text-muted underline">{tx('new rule')}</Link>}
        </form> : <p className="text-[13px] text-muted">{tx('Recurrence rules are set up by the space lead or administrator.')}</p>}
      </div>
    </div>
  );
}
