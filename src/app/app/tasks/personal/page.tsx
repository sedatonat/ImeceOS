import DateField from '@/components/DateField';
import { requireActive } from '@/lib/session';
import type { Item } from '@/lib/tasks';
import { todayTR } from '@/lib/tasks';
import { fmtDate } from '@/lib/format';
import { loadCatalog, loadPeople } from '@/lib/tasks-server';
import { closeDelegationTM, saveDelegationTM } from '../actions';
import { Field, NotInstalled, Row } from '../ui';
import { tx } from '@/lib/tx';

export const dynamic = 'force-dynamic';

/** Delegation (formerly "Handover (leave)"): while active, the delegator's approval steps go to the delegate; open tasks and recurrence rules show in the handover list. */
export default async function Personal(props: { searchParams: Promise<{ id?: string; ok?: string; err?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const cat = await loadCatalog(supabase);
  if (!cat.ok) return <NotInstalled />;
  const [{ data: dels }, { P, people }] = await Promise.all([
    supabase.from('delegations').select('*').order('start_date', { ascending: false }).limit(200),
    loadPeople(supabase),
  ]);
  const t = todayTR();
  const cur: any = (dels ?? []).find((d: any) => d.id === searchParams.id);
  const [{ data: open }, { data: rec }] = cur ? await Promise.all([
    supabase.from('tm_items').select('*').eq('assignee_id', cur.from_user).is('resolved_at', null).order('due_date', { nullsFirst: false }),
    supabase.from('tm_recurrences').select('id, title, freq').eq('assignee_id', cur.from_user).eq('active', true),
  ]) : [{ data: [] as any[] }, { data: [] as any[] }];

  return (
    <div className="min-w-0">
      <div className="antet bg-canvas border-b border-border px-4 py-4 sm:px-6"><p className="text-[12px] text-muted">{tx('Settings / Personal settings')}</p><h1 className="tracking-[-0.01em] mt-1 text-[22px] font-semibold">{tx('Delegation (leave · handover)')}</h1>
        <p className="mt-1 max-w-3xl text-[13px] text-muted">{tx('While you are on leave, your approval steps are assigned to the delegate automatically. Your open items and recurrence rules show in the handover list. Notification preferences:')} <a href="/app/account/notifications" className="text-gold">{tx('My account › Notifications')}</a>.</p></div>
      <div className="grid grid-cols-1 gap-6 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          <div className="card overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Delegator')}</th><th>{tx('Deputy')}</th><th>{tx('Date range')}</th><th>{tx('Why')}</th><th>{tx('Status')}</th><th /></tr></thead>
            <tbody>{(dels ?? []).map((d: any) => { const live = d.status === 'active' && d.start_date <= t && d.end_date >= t; return (
              <tr key={d.id}><td><a href={`?id=${d.id}`} className="text-gold">{P[d.from_user] ?? '—'}</a></td><td>{P[d.to_user] ?? '—'}</td><td>{fmtDate(d.start_date)} – {fmtDate(d.end_date)}</td><td>{d.reason}</td>
                <td>{d.status === 'active' ? (live ? <span className="text-warn">{tx('Delegated')}</span> : d.end_date < t ? tx('Expired') : tx('Scheduled')) : d.status === 'done' ? tx('Finished') : tx('Called off')}</td>
                <td>{d.status === 'active' && <form action={closeDelegationTM}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="status" value="done" /><button className="text-[11px] underline">{tx('end')}</button></form>}</td></tr>); })}</tbody></table></div>
          {cur && (
            <section className="card p-4">
              <p className="kicker">{tx('Handover list')} ·  {P[cur.from_user]} → {P[cur.to_user]} · {fmtDate(cur.start_date)} – {fmtDate(cur.end_date)}</p>
              {cur.handover_note && <p className="mt-2 whitespace-pre-wrap text-[13px]">{cur.handover_note}</p>}
              <p className="mt-3 font-semibold">{tx('Open tasks')} <span className="text-muted">{(open ?? []).length}</span></p>
              <ul className="divide-y divide-border/60">{((open ?? []) as Item[]).map((i) => <Row key={i.id} i={i} s={cat.S[i.status]} who={P[i.assignee_id ?? '']} />)}</ul>
              <p className="mt-3 font-semibold">{tx('Recurrence rules')}</p>
              <ul className="list-disc ps-5 text-[13px]">{(rec ?? []).map((r: any) => <li key={r.id}>{r.title}</li>)}</ul>
            </section>)}
        </div>
        <form action={saveDelegationTM} className="card h-fit space-y-3 p-4">
          <p className="font-semibold">{tx('New delegation')}</p>
          <Field l={`${tx('Delegator (going on leave)')} *`}><select name="from_user" className="input"><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field l={`${tx('Deputy')} *`}><select name="to_user" className="input"><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-2"><Field l={`${tx('Start')} *`}><DateField name="start_date" className="input" /></Field><Field l={`${tx('End')} *`}><DateField name="end_date" className="input" /></Field></div>
          <Field l={tx('Why')}><select name="reason" className="input"><option value="izin">{tx('Annual leave')}</option><option value="gorev">{tx('Assignment / travel')}</option><option value="rapor">{tx('Sick leave')}</option><option value="ayrilis">{tx('Departure')}</option></select></Field>
          <Field l={tx('Handover note')}><textarea name="handover_note" rows={5} className="input" /></Field>
          <button className="btn-gold w-full">{tx('Start delegation')}</button>
        </form>
      </div>
    </div>
  );
}
