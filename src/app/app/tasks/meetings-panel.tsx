import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import type { Item, Space } from '@/lib/tasks';
import { todayTR } from '@/lib/tasks';
import { fmtDate } from '@/lib/format';
import { loadCatalog, loadPeople } from '@/lib/tasks-server';
import { createItem, createMeeting } from './actions';
import { Empty, Field, NotInstalled, Row } from './ui';
import { tx, sys } from '@/lib/tx';
import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';

/** Meetings: every action item is an ACT task (owner, due date and status tracked on the board). */
export default async function MeetingsPanel({ searchParams, spaceId, base }: { searchParams: { m?: string; ok?: string; err?: string }; spaceId?: string; base: string }) {
  const { supabase, user } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const [{ data: ms }, { data: sp }, { P, people }, { data: acts }] = await Promise.all([
    (spaceId ? supabase.from('tm_meetings').select('*').eq('space_id', spaceId) : supabase.from('tm_meetings').select('*')).order('meeting_date', { ascending: false }).limit(200),
    supabase.from('tm_spaces').select('*').is('archived_at', null).order('key'),
    loadPeople(supabase),
    (spaceId ? supabase.from('tm_items').select('*').eq('type_code', 'ACT').eq('space_id', spaceId) : supabase.from('tm_items').select('*').eq('type_code', 'ACT')).order('due_date', { nullsFirst: false }).limit(3000),
  ]);
  const may = await canWrite(supabase, ['tm_meetings', 'tm_items:create']);
  const SP = Object.fromEntries(((sp ?? []) as Space[]).map((s) => [s.id, s]));
  const items = (acts ?? []) as Item[];
  const cur: any = (ms ?? []).find((m: any) => m.number === searchParams.m) ?? null;
  const mine = cur ? items.filter((i) => i.meeting_id === cur.id) : [];
  const legacy = items.filter((i) => !i.meeting_id && !i.resolved_at);
  const open = (id: string) => items.filter((i) => i.meeting_id === id && !i.resolved_at).length;

  return (
    <div className="min-w-0">
      <p className="max-w-3xl text-[13px] text-muted">{tx('Create a meeting and enter action items: each becomes an ACT work item, the assignee is notified, and overdue ones appear in the alert centre.')}</p>
      <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
        <div className="space-y-4">
          <May write={may('tm_meetings')} hide><form action={createMeeting} className="card space-y-3 p-4"><input type="hidden" name="back" value={base} />
            <p className="font-semibold">{tx('New meeting')}</p>
            <Field l={`${tx('Space')} *`}><select name="space_id" required defaultValue={spaceId} className="input">{(sp ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.key} · {sys(s.name)}</option>)}</select></Field>
            <Field l={`${tx('Title')} *`}><input name="title" required className="input" placeholder={tx('Weekly procurement coordination')} /></Field>
            <Field l={tx('Date')}><DateField name="meeting_date" defaultValue={todayTR()} className="input" /></Field>
            <Field l={tx('Attendees')}><input name="attendees" className="input" /></Field>
            <button className="btn-gold w-full">{tx('Create meeting')}</button>
          </form></May>
          <ul className="card divide-y divide-border/60 p-2">{(ms ?? []).map((m: any) => (
            <li key={m.id}><Link href={`${base}?m=${m.number}`} className={`flex items-center gap-2 rounded px-2 py-1.5 text-[13px] ${cur?.id === m.id ? 'bg-surface-2' : 'hover:bg-surface-2'}`}>
              <span className="font-mono text-[11px] text-muted">{m.number}</span><span className="min-w-0 flex-1 truncate">{m.title}</span><span className="text-[11px] text-muted">{fmtDate(m.meeting_date)}</span>{open(m.id) ? <span className="text-[11px] text-warn">{open(m.id)}</span> : null}</Link></li>))}
            {!(ms ?? []).length && <li className="p-2 text-[13px] text-muted">{tx('No meetings yet.')}</li>}</ul>
        </div>
        <div className="space-y-4">
          {cur ? (
            <section className="card p-4">
              <p className="kicker">{cur.number} · {fmtDate(cur.meeting_date)} · {SP[cur.space_id]?.key}</p>
              <h2 className="mt-1 text-[18px] font-semibold">{cur.title}</h2>
              {cur.attendees && <p className="text-[12px] text-muted">{tx('Attendees:')} {cur.attendees}</p>}
              <ul className="mt-3 divide-y divide-border/60">{mine.map((i) => <Row key={i.id} i={i} s={cat.S[i.status]} who={P[i.assignee_id ?? '']} />)}</ul>
              {!mine.length && <p className="mt-2 text-[13px] text-muted">{tx('No actions yet.')}</p>}
              <May write={may('tm_items:create')} hide><form action={createItem} className="mt-4 grid gap-2 sm:grid-cols-[1fr_180px_150px_auto]">
                <input type="hidden" name="space_id" value={cur.space_id} /><input type="hidden" name="type_code" value="ACT" /><input type="hidden" name="meeting_id" value={cur.id} />
                <input type="hidden" name="back" value={`${base}?m=${cur.number}`} /><input type="hidden" name="stay" value="1" />
                <input name="title" required placeholder={tx('Action item')} className="input" />
                <select name="assignee_id" defaultValue={user.id} className="input"><option value="">{tx('Responsible')}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                <DateField name="due_date" className="input" />
                <button className="btn-gold">{tx('Add')}</button>
              </form></May>
            </section>
          ) : <Empty t={tx('Select a meeting on the left or create a new one.')} />}
          {legacy.length > 0 && (
            <section className="card p-4">
              <p className="font-semibold">{tx('Open actions without a meeting')} <span className="text-muted">{legacy.length}</span></p>
              <p className="text-[12px] text-muted">{tx('Imported from the old “Meeting actions” register (meeting name in the description).')}</p>
              <ul className="mt-2 divide-y divide-border/60">{legacy.slice(0, 50).map((i) => <Row key={i.id} i={i} s={cat.S[i.status]} who={P[i.assignee_id ?? '']} space={SP[i.space_id]?.key} />)}</ul>
            </section>)}
        </div>
      </div>
    </div>
  );
}
