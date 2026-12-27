import Link from 'next/link';
import { CalendarClock, CircleOff, Receipt, Users } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import { Bar, Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, Timeline, MoreFields, Select, type Tone } from '@/components/ui';
import { dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { amountInput, fmtDay, fmtNum } from '@/lib/format';
import { sums } from '@/lib/money-sums';
import { numberInput } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { enough, lastDay, perSeat, STEP, subState, TURN, waste, yearly, type Sub, type SubState } from '@/lib/subs';
import { loadSeats, loadSubs, loadTurns } from '@/lib/subs-server';
import { L, tx } from '@/lib/tx';
import { PeopleSelect } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { decideSub, giveSeats, readUse, saveSub, takeSeats } from './actions';

type SP = { id?: string; new?: string; q?: string };
const RANK: Record<SubState, number> = { missed: 0, decide: 1, ends: 2, set: 3, calm: 4 };
const TONE: Record<SubState, Tone> = { missed: 'danger', decide: 'warn', ends: 'warn', set: 'ok', calm: 'muted' };
const STATE = L({ missed: 'Too late to cancel', decide: 'Decide now', ends: 'Runs out soon', set: 'Decided', calm: 'Nothing to do' }) as Record<SubState, string>;

/** Software paid every month or year: who has a seat, who does not use it, and the last day to say no. */
export default async function Subscriptions(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), rights = await loadRights(supabase, 'it');
  const can = rights.has('it.subs.change'), head = <PageTitle title={tx('Subscriptions')} sub={tx('Software paid every month or year: who has a seat, who does not use it, and the last day to cancel')}>{can && <Link href="/app/it/subscriptions?new=1" scroll={false} className="btn-ghost">{tx('New subscription')}</Link>}</PageTitle>;
  if (!rights.has('it.subs.view')) return <div>{head}<div className="p-4 sm:p-6"><div className="card"><Empty title={tx('Prices and seats are not shown to you')} text={tx('That needs the right “Subscriptions: see seats and cost”.')} /></div></div></div>;
  const [{ subs, counts }, people] = await Promise.all([loadSubs(supabase), loadPeople(supabase)]), live = subs.filter((s) => !s.ended_on), old = subs.filter((s) => s.ended_on).sort((a, b) => b.ended_on!.localeCompare(a.ended_on!));
  const rows = live.map((s) => ({ s, st: subState(s, today), w: waste(s, counts.get(s.id)), n: counts.get(s.id)?.people ?? 0 })).sort((a, b) => RANK[a.st] - RANK[b.st] || lastDay(a.s).localeCompare(lastDay(b.s)) || a.s.name.localeCompare(b.s.name, 'tr')), sel = subs.find((s) => s.id === sp.id) ?? null, row = rows.find((r) => r.s.id === sel?.id) ?? null;
  const seated = rows.filter((r) => r.s.per === 'seat'), bought = seated.reduce((a, r) => a + (r.s.seats ?? 0), 0), used = seated.reduce((a, r) => a + r.n, 0), lost = seated.reduce((a, r) => ({ free: a.free + r.w.free, gone: a.gone + r.w.gone, idle: a.idle + r.w.idle }), { free: 0, gone: 0, idle: 0 }), now = rows.filter((r) => ['missed', 'decide', 'ends'].includes(r.st));
  const q = (sp.q ?? '').replace(/[%_,()*\\"]/g, ' ').trim(), [seats, turns, hits, projects] = sel ? await Promise.all([loadSeats(supabase, sel.id), loadTurns(supabase, sel.id), can && q.length > 1 && !sel.ended_on ? supabase.rpc('hr_employee_picker').or(`name.ilike.%${q}%,reg_no.ilike.%${q}%`).limit(25).then((r) => (r.data ?? []) as { id: string; reg_no: string; name: string }[]) : [], loadProjects(supabase)]) : [[], [], [], null];
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries(o).filter(([, v]) => v) as [string, string][]).toString(); return `/app/it/subscriptions${x ? `?${x}` : ''}`; };
  const when = (s: Sub, st: SubState) => st === 'set' ? STEP[s.next_step!] : st === 'missed' ? tx('renews itself on {d}', { d: fmtDay(s.renews_on) }) : st === 'ends' ? tx('ends on {d}', { d: fmtDay(s.renews_on) }) : !s.self_renews ? tx('ends on {d}', { d: fmtDay(s.renews_on) }) : tx('cancel until {d}', { d: fmtDay(lastDay(s)) });
  const cost = (s: Sub) => `${fmtNum(yearly(s), 0)} ${s.currency}`, wasted = (r: (typeof rows)[number]) => [r.w.gone ? tx('{n} of leavers', { n: r.w.gone }) : null, r.w.idle ? tx('{n} not used', { n: r.w.idle }) : null, r.w.free ? tx('{n} free', { n: r.w.free }) : null].filter(Boolean).join(' · ');

  const SubForm = ({ s }: { s: Sub | null }) => <form key={s?.id ?? 'new'} action={saveSub} className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">{s && <input type="hidden" name="id" value={s.id} />}
    <Field label={tx('Name')} required><input name="name" required maxLength={120} defaultValue={s?.name ?? ''} className="input" placeholder={tx('e.g. drawing program, office package')} /></Field>
    <Field label={tx('Paid')}><select name="per" defaultValue={s?.per ?? 'seat'} className="input"><option value="seat">{tx('for every person')}</option><option value="whole">{tx('once for the whole company')}</option></select></Field>
    <Field label={tx('Seats bought')} hint={tx('Empty when it is paid for the whole company')}><input name="seats" inputMode="numeric" defaultValue={numberInput(s?.seats)} className="input" /></Field>
    <Field label={tx('Price (of one seat, or of the whole)')} required><span className="flex gap-2"><input name="price" required inputMode="decimal" defaultValue={amountInput(s?.price)} className="input min-w-0 flex-1" /><Select name="currency" aria-label={tx('Currency')} defaultValue={s?.currency ?? 'USD'} className="input !w-24">{['TRY', 'USD', 'EUR', 'GBP', 'RUB'].map((c) => <option key={c}>{c}</option>)}</Select></span></Field>
    <Field label={tx('The price is for')}><select name="every" defaultValue={s?.every ?? 'year'} className="input"><option value="month">{tx('a month')}</option><option value="year">{tx('a year')}</option></select></Field>
    <Field label={tx('Renews on')} required><DateField name="renews_on" required defaultValue={s?.renews_on ?? ''} className="input" /></Field>
    <Field label={tx('Cancel how many days before')}><input name="notice_days" inputMode="numeric" defaultValue={numberInput(s?.notice_days ?? 30)} className="input" /></Field><Field label={tx('Who decides?')} hint={tx('Gets the reminder before the last day')}><PeopleSelect name="owner_id" list={people.list} value={s?.owner_id} /></Field>
    <label className="flex items-center gap-2 text-[13px] sm:col-span-2"><input type="checkbox" name="self_renews" defaultChecked={s ? s.self_renews : true} />{tx('It renews itself when nobody cancels')}</label>
    <MoreFields what={[tx('Supplier'), tx('What is it used for?'), tx('Then for how many months'), tx('Note')].join(', ')}>
      <Field label={tx('Supplier')}><input name="supplier" maxLength={120} defaultValue={s?.supplier ?? ''} className="input" /></Field>
      <Field label={tx('What is it used for?')} wide><input name="use_for" maxLength={200} defaultValue={s?.use_for ?? ''} className="input" /></Field>
      <Field label={tx('Then for how many months')}><input name="months" inputMode="numeric" defaultValue={numberInput(s?.months ?? 12)} className="input" /></Field>
      <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={600} defaultValue={s?.note ?? ''} className="input" /></Field>
    </MoreFields>
    <button className={`sm:col-span-2 ${s ? 'btn-ghost' : 'btn-gold'}`}>{s ? tx('Save') : tx('Add the subscription')}</button></form>;

  return (
    <div>{head}
      <div className="space-y-4 p-4 sm:p-6">
        {!subs.length ? <div className="card"><Empty title={tx('No subscriptions yet')} text={tx('Enter the software that is paid every month or year. Before the last day to cancel you get a reminder, with the seats nobody uses.')} action={can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('New subscription')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('Cost per year')} value={sums(live.map((s) => ({ amount: yearly(s), cur: s.currency })))} icon={Receipt} sub={live.length === 1 ? tx('one subscription') : tx('{n} subscriptions', { n: live.length })} />
            <Stat label={tx('Seats that are used')} value={`${fmtNum(used - lost.gone - lost.idle, 0)} / ${fmtNum(bought, 0)}`} icon={Users} bar={bought ? { v: used - lost.gone - lost.idle, max: bought } : undefined} sub={tx('of the seats that were bought')} />
            <Stat label={tx('Paid for nobody')} value={sums(rows.map((r) => ({ amount: r.w.money, cur: r.s.currency })))} icon={CircleOff} tone={lost.gone + lost.idle + lost.free ? 'danger' : 'ok'} sub={[lost.gone ? tx('{n} of leavers', { n: lost.gone }) : null, lost.idle ? tx('{n} not used', { n: lost.idle }) : null, lost.free ? tx('{n} free', { n: lost.free }) : null].filter(Boolean).join(' · ') || tx('every seat is used')} />
            <Stat label={tx('To decide now')} value={now.length} icon={CalendarClock} tone={now.some((r) => r.st === 'missed') ? 'danger' : now.length ? 'warn' : 'ok'} sub={now[0] ? `${now[0].s.name}: ${when(now[0].s, now[0].st)}` : tx('nothing in the next 45 days')} />
          </StatGrid>
          {can && lost.gone > 0 && <form action={takeSeats} className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px]"><input type="hidden" name="leavers" value="1" /><span>{lost.gone === 1 ? tx('One person who left the company still holds a seat.') : tx('{n} seats are still held by people who left the company.', { n: lost.gone })}</span><ConfirmButton className="btn-ghost" title={tx('Take these seats back?')} message={tx('The seats become free here. The accounts must be switched off at the supplier too.')} confirmLabel={tx('Take them back')}>{tx('Take these seats back')}</ConfirmButton></form>}
          <Section title={tx('Subscriptions')} n={live.length} sub={tx('What has to be decided first stands on top')} pad={false}>{!rows.length ? <Empty compact title={tx('None is running')} /> : <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Subscription')}</th><th className="hidden md:table-cell">{tx('Seats and use')}</th><th className="hidden text-end sm:table-cell">{tx('Cost per year')}</th><th className="hidden text-end lg:table-cell">{tx('Paid for nobody')}</th><th className="hidden sm:table-cell">{tx('Renewal')}</th></tr></thead>
            <tbody>{rows.map((r) => { const { s, st, w, n } = r; return <tr key={s.id} className={sel?.id === s.id ? 'bg-gold/10' : ''}><td><Link href={url({ id: s.id })} scroll={false} className="font-medium hover:text-gold">{s.name}</Link><span className="block text-[12px] text-muted">{[s.supplier, s.use_for].filter(Boolean).join(' · ')}</span><span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] sm:hidden"><Pill tone={TONE[st]}>{STATE[st]}</Pill><span className="tabular-nums">{cost(s)}</span>{w.seats > 0 && <span className="text-danger">{wasted(r)}</span>}</span></td>
              <td className="hidden min-w-[150px] md:table-cell">{s.per === 'seat' ? <><span className="tabular-nums">{fmtNum(n - w.gone - w.idle, 0)} / {fmtNum(s.seats, 0)}</span><span className="mt-1 block"><Bar value={n - w.gone - w.idle} max={s.seats ?? 1} tone={w.seats / Math.max(1, s.seats ?? 1) > 0.25 ? 'warn' : 'ok'} h={5} /></span></> : <span className="text-muted">{tx('whole company')}</span>}</td>
              <td className="hidden whitespace-nowrap text-end tabular-nums sm:table-cell">{cost(s)}</td><td className="hidden text-end lg:table-cell">{w.seats > 0 ? <><span className="whitespace-nowrap tabular-nums text-danger">{fmtNum(w.money, 0)} {s.currency}</span><span className="block text-[12px] text-muted">{wasted(r)}</span></> : <span className="text-muted">—</span>}</td>
              <td className="hidden sm:table-cell"><Pill tone={TONE[st]}>{STATE[st]}</Pill><span className="mt-0.5 block whitespace-nowrap text-[12px] text-muted">{when(s, st)}</span></td></tr>; })}</tbody></table></div>}</Section>
          {old.length > 0 && <details className="card px-4 py-3 text-[13px]"><summary className="cursor-pointer text-muted">{tx('{n} have ended', { n: old.length })}</summary><ul className="mt-2 divide-y divide-border/60">{old.map((s) => <li key={s.id}><Link href={url({ id: s.id })} scroll={false} className="flex items-center justify-between gap-3 py-2 hover:text-gold"><span>{s.name}</span><span className="text-muted">{fmtDay(s.ended_on)}</span></Link></li>)}</ul></details>}</>}
      </div>

      {can && sp.new === '1' && <SidePanel wide title={tx('New subscription')} close={url({})}><SubForm s={null} /></SidePanel>}
      {sel && <SidePanel wide title={sel.name} sub={[sel.supplier, sel.use_for].filter(Boolean).join(' · ')} close={url({})}><div className="space-y-5">
        {row && <div className="flex flex-wrap items-center gap-2"><Pill tone={TONE[row.st]}>{STATE[row.st]}</Pill><span className="text-[13px] text-muted">{when(sel, row.st)}</span></div>}
        <Props rows={[[tx('Cost per year'), sel.per === 'seat' ? tx('{a} for {n} seats, {b} each', { a: cost(sel), n: sel.seats, b: fmtNum(perSeat(sel), 0) }) : cost(sel)], [tx('Renewal'), sel.ended_on ? tx('ended on {d}', { d: fmtDay(sel.ended_on) }) : tx('{d}, for {n} months', { d: fmtDay(sel.renews_on), n: sel.months })], ...(!sel.ended_on && sel.self_renews ? [[tx('Last day to cancel'), `${fmtDay(lastDay(sel))}${dayDiff(today, lastDay(sel)) >= 0 ? ` · ${tx('{n} days left', { n: dayDiff(today, lastDay(sel)) })}` : ''}`] as [string, string]] : []), [tx('Who decides?'), people.name(sel.owner_id)], ...(sel.note ? [[tx('Note'), sel.note] as [string, string]] : [])]} />
        {row && (sel.next_step ? <div className="rounded-xl border border-ok/40 bg-ok/10 px-3 py-2.5 text-[13px]"><p><b className="font-semibold">{STEP[sel.next_step]}{sel.next_seats ? ` (${sel.next_seats})` : ''}</b> · {people.name(sel.decided_by)}, {fmtDay(sel.decided_on)}{sel.next_why && <span className="block text-muted">{sel.next_why}</span>}{sel.next_step !== 'keep' && dayDiff(today, lastDay(sel)) >= 0 && <span className="mt-1 block">{tx('Tell the supplier by {d}.', { d: fmtDay(lastDay(sel)) })}</span>}</p>{can && <form action={decideSub} className="mt-2"><input type="hidden" name="id" value={sel.id} /><button className="text-[12px] text-gold hover:underline">{tx('Decide again')}</button></form>}</div>
          : can && <Section title={tx('The next renewal')} sub={row.w.seats > 0 && sel.per === 'seat' ? tx('{n} seats would be enough: {a} less every year', { n: enough(sel, counts.get(sel.id)), a: `${fmtNum(row.w.money, 0)} ${sel.currency}` }) : tx('Decide before the last day, or it is decided by itself')}>
            <form action={decideSub} className="grid grid-cols-1 items-start gap-3 sm:grid-cols-[minmax(0,1fr)_110px]"><input type="hidden" name="id" value={sel.id} />
              <Field label={tx('What happens?')} required><select name="what" required defaultValue={row.w.seats > 0 && sel.per === 'seat' ? 'fewer' : ''} className="input"><option value="">—</option><option value="keep">{tx('It goes on as it is')}</option>{sel.per === 'seat' && (sel.seats ?? 0) > 1 && <option value="fewer">{tx('It goes on with fewer seats')}</option>}<option value="end">{tx('It is cancelled')}</option></select></Field>
              {sel.per === 'seat' && (sel.seats ?? 0) > 1 ? <Field label={tx('Seats from then on')}><input name="seats" inputMode="numeric" defaultValue={numberInput(row.w.seats > 0 ? enough(sel, counts.get(sel.id)) : null)} className="input" /></Field> : <span className="hidden sm:block" />}
              <Field label={tx('Why?')} wide><input name="why" maxLength={400} className="input" /></Field><div className="flex justify-end sm:col-span-2"><button className="btn-gold">{tx('Write the decision down')}</button></div></form></Section>)}

        {sel.per === 'seat' && !sel.ended_on && <Section title={tx('Who has a seat')} n={seats.length} sub={sel.used_on ? tx('sign-ins read in for {d}', { d: fmtDay(sel.used_on) }) : tx('nobody has read in the sign-ins yet: who does not use it is not known')} pad={false}>
          {!seats.length ? <Empty compact title={tx('Nobody yet')} /> : <form action={takeSeats}><input type="hidden" name="id" value={sel.id} /><ul className="max-h-[340px] divide-y divide-border/60 overflow-y-auto text-[13px]">{seats.map((p) => <li key={p.seat_id}><label className="flex items-center gap-3 px-4 py-2">{can && <input type="checkbox" name="seat" value={p.seat_id} defaultChecked={!!p.gone_on} />}<span className="min-w-0 flex-1"><span className="block truncate">{p.name}</span><span className="block truncate text-[12px] text-muted">{[p.title, projects?.of(p.project_id)?.name].filter(Boolean).join(' · ')}</span></span>
            <span className="shrink-0 text-end text-[12px]">{p.gone_on ? <Pill tone="danger">{tx('left on {d}', { d: fmtDay(p.gone_on) })}</Pill> : p.idle ? <Pill tone="warn">{p.last_used ? tx('not since {d}', { d: fmtDay(p.last_used) }) : tx('never used')}</Pill> : <span className="text-muted">{p.last_used ? fmtDay(p.last_used) : tx('since {d}', { d: fmtDay(p.since) })}</span>}</span></label></li>)}</ul>
            {can && <div className="flex justify-end border-t border-border/60 px-4 py-2.5"><button className="btn-ghost">{tx('Take the ticked seats back')}</button></div>}</form>}
          {can && <div className="space-y-3 border-t border-border/60 p-4"><form className="flex gap-2" data-nodraft><input type="hidden" name="id" value={sel.id} /><input name="q" defaultValue={sp.q} placeholder={tx('Name or personnel number')} aria-label={tx('Name or personnel number')} className="input" /><button className="btn-ghost">{tx('Search')}</button></form>
            {q.length > 1 && (hits.length ? <form action={giveSeats}><input type="hidden" name="id" value={sel.id} /><ul className="max-h-[220px] divide-y divide-border/60 overflow-y-auto text-[13px]">{hits.map((h) => { const has = seats.some((p) => p.employee_id === h.id); return <li key={h.id}><label className={`flex items-center gap-3 py-1.5 ${has ? 'text-muted' : ''}`}><input type="checkbox" name="person" value={h.id} disabled={has} />{h.name}<span className="text-[12px] text-muted">{h.reg_no}{has ? ` · ${tx('has a seat')}` : ''}</span></label></li>; })}</ul><button className="btn-ghost mt-2">{tx('Give a seat')}</button></form> : <p className="text-[13px] text-muted">{tx('Nobody found')}</p>)}</div>}</Section>}

        {can && sel.per === 'seat' && !sel.ended_on && seats.length > 0 && <details><summary className="cursor-pointer text-[13px] font-medium">{tx('Read in the sign-ins of the supplier')}</summary><form action={readUse} data-reset className="mt-3 space-y-3"><input type="hidden" name="id" value={sel.id} />
          <Field label={tx('Paste the list')} required hint={tx('One person per line: e-mail or name, then the day of the last sign-in. Whoever is not in the list counts as not signed in.')}><textarea name="list" required rows={5} maxLength={60000} className="input font-mono text-[12px]" /></Field>
          <div className="flex flex-wrap items-end justify-between gap-3"><Field label={tx('Day of the list')} required><DateField name="day" required defaultValue={today} className="input" /></Field><button className="btn-ghost">{tx('Read it in')}</button></div></form></details>}
        {turns.length > 0 && <Section title={tx('Renewals so far')}><Timeline items={turns.map((t) => ({ when: fmtDay(t.on_day), who: t.by_user ? people.name(t.by_user) : '', text: [TURN[t.what], t.seats ? tx('{n} seats bought', { n: t.seats }) : null, t.yearly !== null && !['end', 'ran_out'].includes(t.what) ? tx('{a} a year', { a: `${fmtNum(t.yearly, 0)} ${sel.currency}` }) : null, t.why].filter(Boolean).join(' · '), tone: (t.what === 'self' || t.what === 'ran_out' ? 'warn' : 'muted') as Tone }))} /></Section>}
        <Section title={tx('Contract and invoices')}><Files supabase={supabase} type="it_sub" id={sel.id} back={url({ id: sel.id })} can={can} /></Section>
        {can && !sel.ended_on && <details><summary className="cursor-pointer text-[13px] text-muted">{tx('Change this subscription')}</summary><div className="mt-3"><SubForm s={sel} /></div></details>}
      </div></SidePanel>}
    </div>
  );
}
