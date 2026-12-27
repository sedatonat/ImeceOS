import Link from 'next/link';
import { CalendarClock, HandCoins, Landmark, ScrollText } from 'lucide-react';
import DateField from '@/components/DateField';
import { Bar, Empty, Field, Pill, Section, Select, SidePanel, Stat, StatGrid, type Tone } from '@/components/ui';
import { addDays } from '@/lib/claims';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { monthLabel } from '@/lib/finance';
import { freeFor, LIMIT_NAME, loanState, roomOf, roomState, USE_KINDS, whole, yearOf, type LimitKind, type Room, type UseKind } from '@/lib/financing';
import { loadBack, loadBanks, loadDraws, loadDues, loadFx, loadLetters, loadLimits, loadLoans, loadUse } from '@/lib/financing-server';
import { amountInput, fmtDay, fmtNum } from '@/lib/format';
import { parseMoney } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { L, tx } from '@/lib/tx';
import { PageTitle } from '../supply-chain/PageTitle';
import { saveBank } from './actions';
import { NoSight, short, sums, Until } from './parts';

type SP = { bank?: string; new?: string; kind?: string; need?: string; cur?: string };
const TONE: Record<ReturnType<typeof roomState>, Tone> = { over: 'danger', tight: 'warn', ok: 'ok', open: 'muted' };
const WHY = L({ expired: 'its day has passed', closing: 'the site is closing', recovered: 'the client has taken this part of the advance back' }) as Record<string, string>;
const BOND = L({ bid: 'Bid bond', advance: 'Advance payment guarantee', performance: 'Performance bond', warranty: 'Warranty bond', retention: 'Retention bond' }) as Record<string, string>;
const CURRENCIES = ['TRY', 'EUR', 'USD', 'GBP'];

/** What every bank allows and how much of it is used: the first question before a bid, a loan or an order from abroad. */
export default async function Limits(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), rights = await loadRights(supabase, 'financing');
  if (!rights.has('financing.records.view')) return <div><PageTitle title={tx('Bank limits')} /><div className="p-4 sm:p-6"><NoSight /></div></div>;
  const today = todayIst(), can = rights.has('financing.limits.change');
  const [banks, limits, use, back, loans, dues, letters, draws, fx, projects] = await Promise.all([loadBanks(supabase), loadLimits(supabase), loadUse(supabase), loadBack(supabase), loadLoans(supabase), loadDues(supabase), loadLetters(supabase), loadDraws(supabase), loadFx(supabase), loadProjects(supabase)]);
  const lim = (b: string) => limits.filter((l) => l.bank_id === b), used = (b: string) => use.filter((u) => u.bank_id === b), rooms = banks.live.map((b) => ({ b, r: roomOf(lim(b.id), used(b.id), fx) })), strangers = use.filter((u) => !u.bank_id);
  // The free part of one kind over all banks, in lira
  const total = (k: UseKind) => { const f = banks.live.map((b) => freeFor(k, lim(b.id), used(b.id), fx)).filter((x) => x), top = banks.live.flatMap((b) => lim(b.id).filter((l) => l.kind === k)).reduce((a, l) => a + (fx(l.amount, l.currency, 'TRY') ?? 0), 0); return { free: f.reduce((a, x) => a + Math.max(0, fx(x!.free, x!.currency, 'TRY') ?? 0), 0), top, n: f.length }; };
  const G = total('guarantee'), B = total('loan'), live = loans.filter((l) => l.status === 'active' && l.money_on), left = live.map((l) => [l.currency, loanState(dues.get(l.id) ?? [], today).left] as [string, number]);
  const letterOf = new Map(letters.map((c) => [c.id, c])), open = live.flatMap((l) => (dues.get(l.id) ?? []).filter((d) => !d.paid_on && !d.invoice_id).map((d) => ({ id: d.id, on: d.due_on, cur: l.currency, amount: whole(d), what: l.title, sub: `${banks.of(l.bank_id)?.name ?? ''} · ${tx('payment {n} of {m}', { n: d.no, m: dues.get(l.id)!.length })}`, href: `/app/financing/loans?id=${l.id}`, d })));
  const pays = [...open, ...draws.filter((d) => !d.paid_on).map((d) => { const c = letterOf.get(d.letter_id)!; return { id: d.id, on: d.pay_on, cur: c.currency, amount: d.amount, what: c.number ?? tx('Letter of credit'), sub: `${banks.of(c.bank_id)?.name ?? ''} · ${tx('letter of credit')}`, href: `/app/financing/letters?id=${c.id}`, d: null }; })].sort((a, b) => a.on.localeCompare(b.on));
  const soon = pays.filter((p) => p.on <= addDays(today, 30)), years = [...new Set(open.map((o) => o.cur))].map((c) => ({ c, ...yearOf(open.filter((o) => o.cur === c).map((o) => o.d!), today) }));
  const ask = (USE_KINDS as string[]).includes(sp.kind ?? '') ? sp.kind as UseKind : 'guarantee', want = parseMoney(sp.need), cur = CURRENCIES.includes(sp.cur ?? '') ? sp.cur! : 'TRY';
  const answers = want ? banks.live.map((b) => { const f = freeFor(ask, lim(b.id), used(b.id), fx), v = f && fx(f.free, f.currency, cur); return { b, free: v ?? null, until: f?.until ?? null }; }).filter((x) => x.free !== null).sort((a, b) => b.free! - a.free!) : [];
  const returns = back.filter((x) => x.free > 0).sort((a, b) => (fx(b.free, b.currency, 'TRY') ?? 0) - (fx(a.free, a.currency, 'TRY') ?? 0)), saved = returns.filter((r) => r.commission_pct).map((r) => [r.currency, (r.free * r.commission_pct!) / 100] as [string, number]), gain = want && ask === 'guarantee' ? returns.reduce((a, r) => a + (fx(r.free, r.currency, cur) ?? 0), 0) : 0;
  const panel = sp.new && can ? 'new' : banks.of(sp.bank), chosen = panel === 'new' ? null : panel, mine = chosen ? lim(chosen.id) : [];
  const Line = ({ r }: { r: Room }) => { const s = roomState(r); return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-3 gap-y-1 py-2 text-[13px]">
      <span className="min-w-0"><span className={r.kind === 'all' ? 'font-semibold' : ''}>{LIMIT_NAME[r.kind]}</span>{r.items > 0 && <span className="text-[12px] text-muted"> · {tx('{n} records', { n: r.items })}</span>}</span>
      <span className={`text-end tabular-nums ${s === 'over' ? 'font-semibold text-danger' : ''}`}>{r.free === null ? tx('no limit entered') : r.free < -0.5 ? tx('{a} over', { a: short(-r.free, r.currency) }) : tx('{a} free', { a: short(r.free, r.currency) })}</span>
      <span className="col-span-2">{r.limit ? <Bar h={8} value={Math.min(r.used, r.limit)} max={r.limit} tone={s === 'ok' ? 'gold' : TONE[s]} /> : null}<span className="mt-1 flex justify-between gap-3 text-[12px] text-muted"><span className="tabular-nums">{tx('{a} used', { a: short(r.used, r.currency) })}</span>{r.limit !== null && <span className="tabular-nums">{r.capped ? tx('held back by the limit for everything') : tx('of {a}', { a: short(r.limit, r.currency) })}</span>}</span></span>
    </li>); };
  return (
    <div>
      <PageTitle title={tx('Bank limits')} sub={tx('What every bank allows, what is used of it, and what can still be given')}>{can && <Link href="/app/financing?new=1" scroll={false} className="btn-gold">{tx('Add a bank')}</Link>}</PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!banks.live.length ? <div className="card"><Empty icon={Landmark} title={tx('No bank yet')} text={can ? tx('Enter the banks you work with and the limits in their last letter. Loans, letters of guarantee and letters of credit are counted by themselves.') : tx('Nobody has entered a bank. That needs the permission “Financing: banks and their limits”.')} action={can && <Link href="/app/financing?new=1" scroll={false} className="btn-gold">{tx('Add a bank')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('Free for letters of guarantee')} value={short(G.free, 'TRY')} icon={ScrollText} tone={G.top && G.free < G.top / 10 ? 'danger' : 'ok'} sub={G.top ? tx('{p}% of {a} is used', { p: fmtNum(Math.max(0, 100 - (G.free / G.top) * 100), 0), a: short(G.top, 'TRY') }) : tx('no limit entered')} />
            <Stat label={tx('Free for bank loans')} value={short(B.free, 'TRY')} icon={Landmark} tone={B.top && B.free < B.top / 10 ? 'danger' : 'ok'} sub={B.top ? tx('{p}% of {a} is used', { p: fmtNum(Math.max(0, 100 - (B.free / B.top) * 100), 0), a: short(B.top, 'TRY') }) : tx('no limit entered')} />
            <Stat label={tx('Owed to banks')} value={left.length ? sums(left) : 0} icon={HandCoins} href="/app/financing/loans" sub={tx('{n} loans and leases, principal only', { n: live.length })} />
            <Stat label={tx('Due in 30 days')} value={soon.length ? sums(soon.map((p) => [p.cur, p.amount])) : 0} icon={CalendarClock} tone={soon.some((p) => p.on < today) ? 'danger' : 'muted'} sub={soon.length ? tx('the first on {d}', { d: fmtDay(soon[0].on) }) : tx('nothing is due')} />
          </StatGrid>

          <Section title={tx('Which bank can still give it?')} sub={tx('Before a bid, a contract or an order from abroad: enter what you need')}>
            <form className="grid grid-cols-2 gap-3 sm:grid-cols-[200px_200px_100px_auto] sm:items-end sm:justify-start" data-nodraft>
              <Field label={tx('What')}><select name="kind" defaultValue={ask} className="input">{USE_KINDS.map((k) => <option key={k} value={k}>{LIMIT_NAME[k]}</option>)}</select></Field>
              <Field label={tx('Amount')}><input name="need" inputMode="decimal" defaultValue={sp.need ?? ''} className="input tabular-nums" /></Field>
              <Field label={tx('Currency')}><select name="cur" defaultValue={cur} className="input">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
              <button className="btn-ghost">{tx('Show')}</button>
            </form>
            {want ? answers.length ? <ul className="mt-3 divide-y divide-border/60 border-t border-border text-[13px]">{answers.map(({ b, free, until }) => { const enough = free! >= want; return (
              <li key={b.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"><span className="font-medium">{b.name}</span><span className="text-end tabular-nums text-muted sm:text-start">{tx('{a} free', { a: short(free!, cur) })}{until && until <= addDays(today, 60) ? ` · ${tx('the limit ends on {d}', { d: fmtDay(until) })}` : ''}</span>
                <Pill tone={enough ? 'ok' : 'danger'}>{enough ? tx('enough, {a} stays free', { a: short(free! - want, cur) }) : tx('{a} missing', { a: short(want - free!, cur) })}</Pill></li>); })}</ul> : <p className="mt-3 text-[13px] text-muted">{tx('No bank has a limit for this.')}</p> : null}
            {want && gain > 0 && !answers.some((a) => a.free! >= want) ? <p className="mt-2 text-[13px]">{tx('{a} would become free if the letters below came back.', { a: short(gain, cur) })}</p> : null}
          </Section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">{rooms.map(({ b, r }) => { const ends = lim(b.id).map((l) => l.valid_until).filter(Boolean).sort()[0]; return (
            <Section key={b.id} title={b.name} sub={b.contact ? [b.contact, b.phone].filter(Boolean).join(' · ') : undefined} action={<Link href={`/app/financing?bank=${b.id}`} scroll={false} className="btn-ghost">{can ? tx('Limits') : tx('Open')}</Link>}>
              {r.length ? <ul className="-mt-1 divide-y divide-border/60">{r.map((x) => <Line key={x.kind} r={x} />)}</ul> : <p className="text-[13px] text-muted">{tx('No limit is entered and nothing is used.')}</p>}
              {ends && <p className="mt-2 flex flex-wrap items-center gap-2 border-t border-border/60 pt-2 text-[12px] text-muted"><span>{tx('To be renewed by')}</span><Until on={ends} today={today} soon={45} /></p>}
            </Section>); })}
            {strangers.length > 0 && <Section title={tx('Banks that are not on the list')} sub={tx('Letters of guarantee name them; their limits are not known')}><ul className="divide-y divide-border/60 text-[13px]">{strangers.map((u) => <li key={`${u.bank}${u.currency}`} className="flex justify-between gap-3 py-2"><span>{u.bank}</span><span className="tabular-nums">{short(u.amount, u.currency)}</span></li>)}</ul></Section>}
          </div>

          {can && banks.live.length < banks.list.length && <p className="text-[12px] text-muted">{tx('No longer used')}: {banks.list.filter((b) => !b.is_active).map((b, i) => <span key={b.id}>{i ? ', ' : ''}<Link href={`/app/financing?bank=${b.id}`} scroll={false} className="text-gold hover:underline">{b.name}</Link></span>)}</p>}

          {returns.length > 0 && <Section title={tx('Letters of guarantee that could come back')} n={returns.length} pad={false} sub={[tx('{a} of the limit would become free', { a: sums(returns.map((r) => [r.currency, r.free])) }), saved.length ? tx('{a} commission a year would be saved', { a: sums(saved) }) : null].filter(Boolean).join(' · ')}>
            <ul className="divide-y divide-border/60">{returns.map((r) => <li key={r.bond_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[13px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto]">
              <Link href={`/app/cost/bonds?id=${r.bond_id}`} className="min-w-0 font-medium hover:text-gold">{r.number ?? BOND[r.type]}<span className="block text-[12px] font-normal text-muted">{BOND[r.type]}</span></Link>
              <span className="order-last text-[12px] text-muted lg:order-none lg:text-[13px]">{projects.of(r.project_id)?.name ?? ''}<span className="block text-[12px]">{r.bank}</span></span>
              <span className="order-last text-end text-[12px] lg:order-none lg:text-start lg:text-[13px]">{WHY[r.why]}{r.why === 'expired' && r.expiry_date ? ` (${fmtDay(r.expiry_date)})` : ''}</span>
              <span className="text-end font-medium tabular-nums">{r.free < r.amount - 1 ? tx('{a} of {b}', { a: short(r.free, r.currency), b: short(r.amount, r.currency) }) : short(r.free, r.currency)}</span></li>)}</ul>
          </Section>}

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Section title={tx('Due in the next 30 days')} n={soon.length} pad={false}>{soon.length ? <ul className="divide-y divide-border/60">{soon.map((p) => <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2.5 text-[13px]"><Link href={p.href} className="min-w-0 hover:text-gold"><span className="block truncate font-medium">{p.what}</span><span className="block truncate text-[12px] text-muted">{p.sub}</span></Link><span className="text-end"><span className="block font-medium tabular-nums">{fmtNum(p.amount, 0)} {p.cur}</span><Until on={p.on} today={today} soon={7} /></span></li>)}</ul> : <Empty compact title={tx('Nothing is due in the next 30 days')} />}</Section>
            {years.map((y) => { const top = Math.max(1, ...y.months.map((m) => m.principal + m.cost)); return (
              <Section key={y.c} title={years.length > 1 ? `${tx('The next twelve months')} · ${y.c}` : tx('The next twelve months')} sub={y.later > 0.5 ? tx('{a} more after that', { a: short(y.later, y.c) }) : tx('Loans and leasing')}>
                <div className="mb-3 flex gap-4 text-[12px] text-muted"><span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-[10px] w-[10px] rounded-sm bg-accent" />{tx('Principal')}</span><span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-[10px] w-[10px] rounded-sm bg-gold" />{tx('Interest, tax, fees')}</span></div>
                <ul className="space-y-1.5">{y.months.map((m) => <li key={m.month} className="grid grid-cols-[84px_minmax(0,1fr)_96px] items-center gap-3 text-[13px]"><span className="text-muted">{monthLabel(m.month.slice(0, 7))}</span><span className="flex h-[14px] gap-[2px] overflow-hidden rounded-md track"><span className="bg-accent" style={{ width: `${(m.principal / top) * 100}%` }} title={`${tx('Principal')}: ${fmtNum(m.principal, 0)}`} /><span className="bg-gold" style={{ width: `${(m.cost / top) * 100}%` }} title={`${tx('Interest, tax, fees')}: ${fmtNum(m.cost, 0)}`} /></span><span className="text-end tabular-nums">{m.principal + m.cost > 0.5 ? short(m.principal + m.cost, '') : '—'}</span></li>)}</ul>
              </Section>); })}
          </div>
        </>}
      </div>

      {panel && <SidePanel wide title={chosen ? chosen.name : tx('Add a bank')} sub={tx('The limits as they stand in the last letter of the bank')} close="/app/financing">
        {can ? <form action={saveBank} className="space-y-4">
          {chosen && <input type="hidden" name="id" value={chosen.id} />}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={tx('Name')} required hint={tx('As it is written on the letters of guarantee, so that they are counted here')}><input name="name" required maxLength={120} defaultValue={chosen?.name} className="input" /></Field>
            <Field label={tx('What is it')}><Select name="kind" defaultValue={chosen?.kind ?? 'bank'} className="input"><option value="bank">{tx('Bank')}</option><option value="lessor">{tx('Leasing company')}</option></Select></Field>
            <Field label={tx('Our contact there')}><input name="contact" maxLength={160} defaultValue={chosen?.contact ?? ''} className="input" /></Field><Field label={tx('Phone')}><input name="phone" type="tel" maxLength={40} defaultValue={chosen?.phone ?? ''} className="input" /></Field>
          </div>
          <div className="space-y-3">{(['all', ...USE_KINDS] as LimitKind[]).map((k) => { const l = mine.find((x) => x.kind === k); return (
            <fieldset key={k} className="grid grid-cols-2 gap-2 rounded-xl border border-border p-3 sm:grid-cols-[minmax(0,1fr)_170px_96px_150px] sm:items-end"><legend className="sr-only">{LIMIT_NAME[k]}</legend>
              <p className="col-span-2 text-[13px] font-medium sm:col-span-1 sm:pb-2">{LIMIT_NAME[k]}<span className="block text-[12px] font-normal text-muted">{k === 'all' ? tx('Ceiling over all of them') : tx('Empty: this bank has none')}</span></p>
              <Field label={tx('Limit')}><input name={`amount_${k}`} inputMode="decimal" defaultValue={l ? amountInput(l.amount) : ''} className="input tabular-nums" /></Field>
              <Field label={tx('Currency')}><Select name={`currency_${k}`} defaultValue={l?.currency ?? 'TRY'} className="input">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
              <span className="col-span-2 sm:col-span-1"><Field label={tx('Valid until')}><DateField name={`until_${k}`} defaultValue={l?.valid_until ?? ''} /></Field></span></fieldset>); })}</div>
          <Field label={tx('Note')}><textarea name="note" rows={2} maxLength={500} defaultValue={chosen?.note ?? ''} className="input" /></Field>
          {chosen && <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="gone" defaultChecked={!chosen.is_active} />{tx('We no longer work with this bank')}</label>}
          <button className="btn-gold w-full">{tx('Save')}</button>
        </form> : chosen && <ul className="divide-y divide-border/60">{roomOf(mine, used(chosen.id), fx).map((x) => <Line key={x.kind} r={x} />)}</ul>}
      </SidePanel>}
    </div>);
}
