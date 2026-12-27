import Link from 'next/link';
import { Banknote, CalendarClock, HandCoins, Hourglass } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import CopyText from '@/components/CopyText';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import { Bar, Empty, Field, Pill, Props, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { addDays } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { todayIst } from '@/lib/day';
import { amountInput, fmtDay, fmtMoney, fmtNum, pctText } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { CALL_NAME, CALL_TONE, callState, counts, GIVEN, MONEY_NAME, sharesOf, type Call, type Money, type MoneyKind, type Share, type Venture } from '@/lib/ventures';
import { loadBooks, loadVentures } from '@/lib/ventures-server';
import { PageTitle } from '../../supply-chain/PageTitle';
import { agreeMove, dropCall, dropMove, saveCall, saveMove } from '../actions';
import { money, NoSight, share, sums, Until, VenturePick } from '../parts';
import { only } from '@/lib/only';

type SP = { all?: string; v?: string; t?: string; id?: string; m?: string; new?: string; give?: string; edit?: string; amount?: string; due?: string };

/** Calls for money with the day of every partner, and what the partners gave in money, machines, staff and letters. */
export default async function Calls(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), rights = await loadRights(supabase, 'ventures'), head = { title: tx('Cash calls and contributions'), sub: tx('What was asked of every partner, what came, and what the others still have to accept') };
  if (!rights.has('ventures.records.view')) return <div><PageTitle {...head} /><div className="p-4 sm:p-6"><NoSight /></div></div>;
  const [vs, books, people] = await Promise.all([loadVentures(supabase), loadBooks(supabase), loadPeople(supabase)]), can = rights.has('ventures.accounts.change'), given = sp.t === 'given';
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ v: sp.v, t: sp.t, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/ventures/calls${q ? `?${q}` : ''}`; };
  const of = (id: string) => vs.list.find((v) => v.id === id)!, live = vs.list.filter((v) => !v.closed_on), partner = new Map(vs.partners.map((p) => [p.id, p])), shares = (c: Call) => sharesOf(c, vs.of(c.venture_id), books.parts, books.moves, of(c.venture_id).late_pct, today);
  const calls = books.calls.filter((c) => !sp.v || c.venture_id === sp.v).map((c) => { const s = shares(c); return { c, s, st: callState(s), open: s.reduce((a, x) => a + x.open, 0), v: of(c.venture_id) }; }), rank = { late: 0, open: 1, paid: 2 };
  calls.sort((a, b) => rank[a.st] - rank[b.st] || (a.st === 'paid' ? b.c.due_on.localeCompare(a.c.due_on) : a.c.due_on.localeCompare(b.c.due_on)) || a.c.number.localeCompare(b.c.number));
  const moves = books.moves.filter((m) => !sp.v || m.venture_id === sp.v), waiting = moves.filter((m) => !counts(m)), rows = [...waiting, ...moves.filter(counts)];
  const late = calls.flatMap((x) => x.s.filter((s) => s.late).map((s) => [x.v.currency, s.open] as [string, number])), open = calls.flatMap((x) => (x.open ? [[x.v.currency, x.open] as [string, number]] : [])), year = moves.filter((m) => m.kind === 'cash' && m.call_id && m.on_day >= addDays(today, -365)), due = new Map(books.calls.map((c) => [c.id, c.due_on])), good = year.filter((m) => m.on_day <= due.get(m.call_id!)!).length;
  const sel = calls.find((x) => x.c.id === sp.id) ?? (sp.id ? books.calls.filter((c) => c.id === sp.id).map((c) => { const s = shares(c); return { c, s, st: callState(s), open: s.reduce((a, x) => a + x.open, 0), v: of(c.venture_id) }; })[0] : undefined), entry = books.moves.find((m) => m.id === sp.m);
  return (
    <div>
      <PageTitle {...head}>
        {vs.list.length > 1 && <VenturePick list={vs.list} cur={sp.v} keep={{ t: sp.t }} />}
        {can && live.length > 0 && <><Link href={url({ give: '1' })} scroll={false} className="btn-ghost">{tx('Enter what a partner gave')}</Link><Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Ask for money')}</Link></>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!vs.list.length ? <div className="card"><Empty icon={HandCoins} title={tx('No venture is entered')} text={tx('Enter the partners and their shares first.')} action={<Link href="/app/ventures" className="btn-ghost">{tx('Where do the partners stand?')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('Past the day')} value={late.length ? sums(late) : '0'} icon={CalendarClock} tone={late.length ? 'danger' : 'ok'} sub={late.length ? tx('{n} payments are late', { n: late.length }) : tx('no partner is late')} />
            <Stat label={tx('Asked for, not here yet')} value={open.length ? sums(open) : '0'} icon={Banknote} tone={open.length ? 'warn' : 'ok'} sub={tx('{n} open calls', { n: calls.filter((x) => x.open).length })} />
            <Stat label={tx('Waits for the other partners')} value={waiting.length} icon={Hourglass} tone={waiting.length ? 'warn' : 'ok'} href={waiting.length ? url({ t: 'given' }) : undefined} sub={waiting.length ? sums(waiting.map((m) => [of(m.venture_id).currency, m.amount])) : tx('everything is accepted')} />
            <Stat label={tx('Paid in time')} value={year.length ? tx('{n}%', { n: Math.round((good / year.length) * 100) }) : '—'} icon={HandCoins} sub={tx('{a} of {b} payments in the last year', { a: good, b: year.length })} />
          </StatGrid>
          <section className="card overflow-hidden">
            <StatusTabs cur={given ? 'given' : ''} href={(k) => url({ t: k || undefined })} tabs={[{ k: '', l: tx('Calls for money'), n: calls.length, tone: late.length ? 'danger' : undefined }, { k: 'given', l: tx('What the partners gave'), n: moves.length, tone: waiting.length ? 'gold' : undefined }]} />
            {!given ? (calls.length ? <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Cash call')}</th><th className="hidden lg:table-cell">{tx('Venture')}</th><th className="hidden sm:table-cell">{tx('To be paid by')}</th><th className="hidden md:table-cell">{tx('Partners')}</th><th className="text-end">{tx('Amount')}</th><th className="hidden text-end sm:table-cell">{tx('State')}</th></tr></thead>
                <tbody>{firstRows(calls, sp).map((x) => <tr key={x.c.id} className={`group ${sel?.c.id === x.c.id ? 'bg-gold/10' : ''}`}><td><Link href={url({ id: x.c.id })} scroll={false} className="block"><span className="block font-medium group-hover:text-gold">{x.c.why}</span><span className="block text-[11px] text-muted">{x.c.number}<span className="sm:hidden"> · {fmtDay(x.c.due_on)}</span></span>{x.open > 0 && <span className="mt-1 block sm:hidden"><Pill tone={CALL_TONE[x.st]}>{CALL_NAME[x.st]}</Pill></span>}</Link></td>
                  <td className="hidden text-[13px] text-muted lg:table-cell">{x.v.name}</td><td className="hidden whitespace-nowrap text-[13px] sm:table-cell">{x.open ? <Until on={x.c.due_on} today={today} /> : fmtDay(x.c.due_on)}</td>
                  <td className="hidden md:table-cell"><ul className="space-y-0.5 text-[12px]">{x.s.map((s) => <li key={s.p.id} className={s.late ? 'text-danger' : s.open ? '' : 'text-muted'}>{s.p.ours ? tx('We') : s.p.name}: {s.open ? tx('{n} open', { n: fmtMoney(s.open, 0) }) : tx('paid')}</li>)}</ul></td>
                  <td className="whitespace-nowrap text-end text-[13px] tabular-nums">{fmtMoney(x.c.amount, 0)} {x.v.currency}</td><td className="hidden text-end sm:table-cell"><Pill tone={CALL_TONE[x.st]}>{CALL_NAME[x.st]}</Pill></td></tr>)}</tbody></table><MoreRows of={calls.length} /></div>
              : <Empty icon={HandCoins} title={tx('Nothing was asked of the partners yet')} text={tx('A call says how much is needed, what for and by which day. Every partner then owes his share of it.')} action={can && live.length > 0 && <Link href={url({ new: '1' })} scroll={false} className="btn-ghost">{tx('Ask for money')}</Link>} />)
            : rows.length ? <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('What')}</th><th className="hidden md:table-cell">{tx('Partner')}</th><th className="hidden sm:table-cell">{tx('Day')}</th><th className="text-end">{tx('Amount')}</th><th className="hidden text-end sm:table-cell">{tx('Does it count?')}</th></tr></thead>
                <tbody>{firstRows(rows, sp).map((m) => { const p = partner.get(m.partner_id), c = m.call_id ? books.calls.find((q) => q.id === m.call_id) : null, v = of(m.venture_id); return <tr key={m.id} className={`group ${entry?.id === m.id ? 'bg-gold/10' : ''}`}><td><Link href={url({ m: m.id })} scroll={false} className="block"><span className="block font-medium group-hover:text-gold">{m.what ?? c?.why ?? MONEY_NAME[m.kind]}</span><span className="block text-[11px] text-muted">{[MONEY_NAME[m.kind], c?.number].filter(Boolean).join(' · ')}<span className="md:hidden"> · {p?.name}</span><span className="sm:hidden"> · {fmtDay(m.on_day)}</span></span>{!counts(m) && <span className="mt-1 block sm:hidden"><Pill tone="gold">{tx('not accepted yet')}</Pill></span>}</Link></td>
                  <td className="hidden text-[13px] md:table-cell">{p?.name}<span className="block text-[11px] text-muted">{v.name}</span></td><td className="hidden whitespace-nowrap text-[13px] sm:table-cell">{fmtDay(m.on_day)}</td><td className="whitespace-nowrap text-end text-[13px] tabular-nums">{m.kind === 'out' ? '−' : ''}{fmtMoney(m.amount, 0)} {v.currency}</td>
                  <td className="hidden text-end sm:table-cell">{counts(m) ? <span className="whitespace-nowrap text-[12px] text-muted">{m.agreed_on ? tx('accepted on {d}', { d: fmtDay(m.agreed_on) }) : tx('yes, it is money')}</span> : <Pill tone="gold">{tx('not accepted yet')}</Pill>}</td></tr>; })}</tbody></table><MoreRows of={rows.length} /></div>
              : <Empty compact title={tx('Nothing is entered yet')} />}
          </section>
        </>}
      </div>
      {can && sp.new ? <CallForm /> : can && sp.give ? <GiveForm /> : sel ? (sp.edit && can ? <CallForm x={sel.c} /> : <CallPanel x={sel} />) : entry ? <EntryPanel m={entry} /> : null}
    </div>);

  function CallForm({ x }: { x?: Call }) {
    const typed = sp.amount && Number(sp.amount) > 0 ? Number(sp.amount) : null, one = live.length === 1 ? live[0].id : sp.v, days = live.find((v) => v.id === one)?.call_days;
    return (
      <SidePanel wide title={x ? tx('Edit the call') : tx('Ask the partners for money')} sub={x?.number ?? tx('Every partner owes his share of the amount')} close={x ? url({ id: x.id }) : url({})}>
        <form action={saveCall} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="v" value={sp.v ?? ''} />
          {x ? <input type="hidden" name="id" value={x.id} /> : <Field label={tx('Venture')} required wide><select name="venture_id" required defaultValue={one ?? only(live)} className="input"><option value="">—</option>{live.map((v) => <option key={v.id} value={v.id}>{v.name} · {v.currency}</option>)}</select></Field>}
          <Field label={tx('How much is needed in all?')} required hint={tx('in the currency of the account')}><input name="amount" required inputMode="decimal" defaultValue={amountInput(x?.amount ?? typed)} className="input tabular-nums" /></Field>
          <Field label={tx('To be paid by')} hint={x ? undefined : days ? tx('empty: {n} days after today, as agreed', { n: days }) : tx('empty: as many days as the agreement says')}><DateField name="due_on" defaultValue={x?.due_on ?? sp.due ?? ''} /></Field>
          <Field label={tx('What is the money needed for?')} required wide><input name="why" required maxLength={500} defaultValue={x?.why} placeholder={tx('Steel, wages and subcontractors of January')} className="input" /></Field>
          <Field label={tx('Asked on')}><DateField name="asked_on" defaultValue={x?.asked_on ?? today} /></Field>
          <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
      </SidePanel>);
  }
  function GiveForm({ m }: { m?: Money }) {
    const kinds: MoneyKind[] = ['cash', ...GIVEN, 'out'];
    return (
      <SidePanel wide title={m ? tx('Edit the entry') : tx('What did the partner give?')} sub={m ? partner.get(m.partner_id)?.name : tx('Money counts at once; everything else when the others have accepted the amount')} close={m ? url({ m: m.id }) : url({})}>
        <form action={saveMove} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="back" value={m ? url({ m: m.id }) : url({ t: 'given' })} />
          {m ? <><input type="hidden" name="id" value={m.id} /><input type="hidden" name="partner_id" value={m.partner_id} /></> : <>
            <Field label={tx('Partner')} required wide><select name="partner_id" required defaultValue="" className="input"><option value="">—</option>{live.map((v) => <optgroup key={v.id} label={`${v.name} · ${v.currency}`}>{vs.of(v.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>)}</select></Field>
            <Field label={tx('Kind')} required><select name="kind" required defaultValue="machine" className="input">{kinds.map((k) => <option key={k} value={k}>{MONEY_NAME[k]}</option>)}</select></Field></>}
          <Field label={tx('Day')} required><DateField name="on" required defaultValue={m?.on_day ?? today} /></Field>
          <Field label={tx('Amount')} required hint={tx('in the currency of the account')}><input name="amount" required inputMode="decimal" defaultValue={amountInput(m?.amount)} className="input tabular-nums" /></Field>
          <Field label={tx('What exactly?')} hint={tx('for example the machine, the months and the monthly price')} wide><input name="what" maxLength={500} defaultValue={m?.what ?? ''} className="input" /></Field>
          <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
      </SidePanel>);
  }
  function CallPanel({ x }: { x: { c: Call; s: Share[]; open: number; v: Venture; st: keyof typeof CALL_NAME } }) {
    const paid = x.s.some((s) => s.paid > 0), first = x.s.find((s) => s.open), own = books.moves.filter((m) => m.call_id === x.c.id);
    const text = (s: Share) => [`${s.p.person ?? s.p.name},`, '', tx('For {venture} we ask you for your share of {share}: {n}.', { venture: x.v.name, share: share(s.p.share), n: money(s.open || s.amount, x.v.currency) }), tx('It is needed for: {why}', { why: x.c.why }), tx('Please pay by {d}. Our reference: {ref}.', { d: fmtDay(x.c.due_on), ref: x.c.number })].join('\n');
    return (
      <SidePanel wide title={x.c.why} sub={`${x.c.number} · ${x.v.name}`} close={url({})} actions={<><Pill tone={CALL_TONE[x.st]}>{CALL_NAME[x.st]}</Pill>{can && <Link href={url({ id: x.c.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}</>}>
        <div className="space-y-5">
          <Props rows={[[tx('Asked for in all'), money(x.c.amount, x.v.currency)], [tx('Asked on'), fmtDay(x.c.asked_on)], [tx('To be paid by'), <Until key="u" on={x.c.due_on} today={today} />], [tx('Still open'), money(x.open, x.v.currency)]]} />
          <ul className="space-y-3">{x.s.map((s) => (
            <li key={s.p.id} className="rounded-xl border border-border p-3"><div className="flex flex-wrap items-baseline justify-between gap-x-4"><p className="min-w-0 text-[13px] font-medium">{s.p.name} <span className="font-normal text-muted">{share(s.p.share)}</span></p><p className="whitespace-nowrap text-[13px] tabular-nums">{tx('{a} of {b}', { a: fmtMoney(s.paid), b: money(s.amount, x.v.currency) })}</p></div>
              <div className="my-2"><Bar value={s.paid} max={s.amount} tone={s.late ? 'danger' : s.open ? 'gold' : 'ok'} ticks={false} /></div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]"><span className={s.late ? 'text-danger' : 'text-muted'}>{!s.open ? tx('paid on {d}', { d: fmtDay(s.lastOn) }) : s.late ? tx('{n} days late, {a} open', { n: s.late, a: money(s.open, x.v.currency) }) : tx('{a} open', { a: money(s.open, x.v.currency) })}{s.interest > 0 && <> · {tx('interest {n}', { n: money(s.interest, x.v.currency) })}</>}</span>{s.open > 0 && !s.p.ours && <CopyText text={text(s)} label={tx('Text for this partner')} className="text-[12px] text-gold hover:underline" />}</div></li>))}</ul>
          {can && first && <form action={saveMove} data-reset className="grid grid-cols-1 items-start gap-3 rounded-xl border border-border p-4 sm:grid-cols-2"><p className="text-[13px] font-semibold sm:col-span-2">{tx('Money has come')}</p><input type="hidden" name="venture_id" value={x.v.id} /><input type="hidden" name="call_id" value={x.c.id} /><input type="hidden" name="kind" value="cash" /><input type="hidden" name="back" value={url({ id: x.c.id })} />
            <Field label={tx('Which partner?')} wide><select name="partner_id" defaultValue={first.p.id} className="input">{x.s.filter((s) => s.open).map((s) => <option key={s.p.id} value={s.p.id}>{s.p.name} · {tx('{n} open', { n: fmtMoney(s.open) })}</option>)}</select></Field><Field label={tx('Amount')} hint={tx('empty: everything that is open')}><input name="amount" inputMode="decimal" className="input tabular-nums" /></Field><Field label={tx('Day')}><DateField name="on" defaultValue={today} /></Field><button className="btn-gold sm:col-span-2">{tx('Enter the payment')}</button></form>}
          {own.length > 0 && <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('What came')}</p><ul className="divide-y divide-border/60 text-[13px]">{own.map((m) => <li key={m.id}><Link href={url({ t: 'given', m: m.id })} scroll={false} className="flex justify-between gap-4 py-1.5 hover:text-gold"><span>{fmtDay(m.on_day)} · {partner.get(m.partner_id)?.name}</span><span className="whitespace-nowrap tabular-nums">{money(m.amount, x.v.currency)}</span></Link></li>)}</ul></div>}
          {x.v.late_pct !== null && <p className="text-[12px] text-muted">{tx('The agreement charges {n} a year on late payments.', { n: pctText(fmtNum(x.v.late_pct, 2)) })}</p>}
          {can && !paid && <form action={dropCall} className="border-t border-border pt-4"><input type="hidden" name="id" value={x.c.id} /><input type="hidden" name="back" value={url({})} /><DeleteButton what={x.c.number} className="text-[13px] text-danger">{tx('Delete')}</DeleteButton></form>}
        </div>
      </SidePanel>);
  }
  function EntryPanel({ m }: { m: Money }) {
    const v = of(m.venture_id), p = partner.get(m.partner_id), c = m.call_id ? books.calls.find((q) => q.id === m.call_id) : null, kind = GIVEN.includes(m.kind), here = url({ m: m.id });
    if (sp.edit && can && !m.agreed_on) return <GiveForm m={m} />;
    return (
      <SidePanel wide title={m.what ?? c?.why ?? MONEY_NAME[m.kind]} sub={[p?.name, v.name].filter(Boolean).join(' · ')} close={url({})} actions={<>{kind && <Pill tone={m.agreed_on ? 'ok' : 'gold'}>{m.agreed_on ? tx('accepted') : tx('not accepted yet')}</Pill>}{can && !m.agreed_on && <Link href={url({ m: m.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}</>}>
        <div className="space-y-5">
          <Props rows={[[tx('Kind'), MONEY_NAME[m.kind]], [tx('Amount'), money(m.amount, v.currency)], [tx('Day'), fmtDay(m.on_day)], [tx('Cash call'), c ? <Link key="c" href={url({ t: undefined, id: c.id })} className="text-gold hover:underline">{c.number}</Link> : false], [tx('Accepted by the others on'), m.agreed_on ? fmtDay(m.agreed_on) : false], [tx('Entered by'), people.name(m.created_by)]]} />
          {can && kind && !m.agreed_on && <form action={agreeMove} className="grid grid-cols-1 items-end gap-3 rounded-xl border border-border p-4 sm:grid-cols-2"><p className="text-[13px] font-semibold sm:col-span-2">{tx('The other partners accept it')}</p><p className="-mt-2 text-[12px] text-muted sm:col-span-2">{tx('Until then it does not count against the share. The amount may be the one that was agreed in the end.')}</p><input type="hidden" name="id" value={m.id} /><input type="hidden" name="back" value={here} /><Field label={tx('Accepted amount')}><input name="amount" inputMode="decimal" defaultValue={amountInput(m.amount)} className="input tabular-nums" /></Field><Field label={tx('Accepted on')} required><DateField name="on" required defaultValue={today} /></Field><button className="btn-gold sm:col-span-2">{tx('Enter as accepted')}</button></form>}
          {can && <div className="flex flex-wrap gap-2 border-t border-border pt-4">{m.agreed_on ? <form action={agreeMove}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="back" value={here} /><ConfirmButton className="btn-ghost" title={tx('Take the acceptance back?')} message={tx('The amount then no longer counts against the share of this partner.')} confirmLabel={tx('Take it back')}>{tx('Take the acceptance back')}</ConfirmButton></form>
            : <form action={dropMove}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="back" value={url({ t: 'given' })} /><DeleteButton what={m.what ?? MONEY_NAME[m.kind]} className="btn-ghost text-danger">{tx('Delete')}</DeleteButton></form>}</div>}
        </div>
      </SidePanel>);
  }
}
