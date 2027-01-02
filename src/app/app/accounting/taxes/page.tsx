import Link from 'next/link';
import { AlarmClock, CalendarClock, CircleCheck, Wallet } from 'lucide-react';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Pill, Section, Select, SidePanel, Stat, StatGrid, type Tone } from '@/components/ui';
import { loadTaxes, loadTills, tillFor } from '@/lib/cash-desk-server';
import { shortMoney } from '@/lib/cash-weeks';
import { addDays } from '@/lib/claims';
import { monthLabel } from '@/lib/finance';
import { fmtDay, fmtNum, amountInput } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/day';
import { periodName, TAX_FREQ, TAX_SOURCE, taxState, whenDue, type TaxDue, type TaxRule, type TaxState } from '@/lib/taxes';
import { tx, uiLang, uiLocale } from '@/lib/tx';
import { NoAccess } from '../nav';
import { saveTax, saveTaxRule } from './actions';

type SP = { y?: string; r?: string; d?: string; rules?: string; rule?: string };
const TONE: Record<TaxState, Tone> = { done: 'ok', late: 'danger', soon: 'warn', filed: 'gold', open: 'muted' };

/** What has to be sent and paid, on which day, and how much it will be. */
export default async function Taxes(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), rights = await loadRights(supabase, 'acc'), can = rights.has('acc.taxes.manage'), { data: seen } = await supabase.rpc('acc_tax_seen');
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ y: sp.y, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/accounting/taxes${q ? `?${q}` : ''}`; };
  const head = (more?: React.ReactNode) => <><PageHead title={tx('Tax calendar')} kicker={tx('What is sent, what is paid, and when')} sub={tx('VAT comes from the books, income tax and premiums from the payroll. When you write that a VAT return was sent, the month is closed in the books; when you write that it was paid, the bank entry is made.')}>{more}</PageHead></>;
  if (!seen) return <div>{head()}<NoAccess what={tx('Tax calendar: amounts, filed and paid')} /></div>;
  const year = /^20\d\d$/.test(sp.y ?? '') ? sp.y! : null, [list, tills, rules] = await Promise.all([loadTaxes(supabase, year ? `${year}-01-01` : addDays(today, -60), year ? `${year}-12-31` : addDays(today, 75)), loadTills(supabase),
    sp.rules || sp.rule ? supabase.from('acc_tax_rules').select('id, code, name, name_en, freq, after, due_month, day, prior, source, pays, account, since, active, sort').order('sort').order('name').then((r) => (r.data ?? []) as TaxRule[]) : []]);
  const name = (t: { name: string; name_en: string | null }) => (uiLang() === 'en' ? t.name_en ?? t.name : t.name), st = (t: TaxDue) => taxState(t, today), open = list.filter((t) => st(t).state !== 'done'), late = open.filter((t) => st(t).state === 'late');
  const soon = open.filter((t) => t.pays && st(t).days <= 30), first = open.find((t) => st(t).days >= 0), paid = list.filter((t) => t.paid_on && t.paid_on >= addDays(today, -60));
  const months = [...new Set(list.filter((t) => year || st(t).state !== 'late').map((t) => t.due_on.slice(0, 7)))].sort(), shown = (m: string) => list.filter((t) => t.due_on.slice(0, 7) === m && (year || (st(t).state !== 'late' && (st(t).state !== 'done' || m >= today.slice(0, 7)))));
  const says = (t: TaxDue) => { const { state, days } = st(t); return state === 'done' ? (t.paid_on ? tx('paid {d}', { d: fmtDay(t.paid_on) }) : tx('sent {d}', { d: fmtDay(t.filed_on) })) : days < 0 ? tx('{n} days late', { n: -days }) : days === 0 ? tx('today') : days === 1 ? tx('tomorrow') : tx('in {n} days', { n: days }); };
  const amount = (t: TaxDue) => (!t.pays ? tx('only sent') : t.amount === null ? '—' : `${t.guess ? '≈ ' : ''}${fmtNum(t.amount)} TRY`);
  const sel = sp.r && sp.d ? list.find((t) => t.rule_id === sp.r && t.period === sp.d) ?? null : null, here = sel ? url({ r: sel.rule_id, d: sel.period }) : url({}), item = sel ? (await supabase.from('acc_tax_items').select('id').eq('rule_id', sel.rule_id).eq('period', sel.period).maybeSingle()).data : null;
  const monthName = (m: number) => new Date(Date.UTC(2026, m - 1, 15)).toLocaleDateString(uiLocale(), { month: 'long' }), rule = sp.rule === 'new' ? null : rules.find((r) => r.id === sp.rule);
  const Rows = ({ of }: { of: TaxDue[] }) => <ul className="divide-y divide-border/60">{of.map((t) => { const s = st(t); return (
    <li key={`${t.rule_id}${t.period}`}><Link href={url({ r: t.rule_id, d: t.period })} scroll={false} className={`grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2.5 text-[13px] hover:bg-surface-2/50 lg:grid-cols-[44px_minmax(0,1fr)_190px_170px] ${sel?.rule_id === t.rule_id && sel.period === t.period ? 'bg-gold/10' : ''} ${s.state === 'done' && !year ? 'opacity-70' : ''}`}>
      <span className="text-center leading-tight"><b className="block text-[17px] font-semibold tabular-nums">{t.due_on.slice(8)}</b><span className="block text-[11px] text-muted">{new Date(`${t.due_on}T12:00:00Z`).toLocaleDateString(uiLocale(), { month: 'short', timeZone: 'UTC' })}</span></span>
      <span className="min-w-0"><b className="block truncate font-medium">{name(t)}</b><span className="block truncate text-[12px] text-muted">{periodName(t.freq, t.period)}{t.moved ? ` · ${tx('the day was moved')}` : ''}{t.filed_on && !t.paid_on && t.pays ? ` · ${tx('sent, to be paid')}` : ''}{t.note ? ` · ${t.note}` : ''}</span></span>
      <span className="text-end tabular-nums">{amount(t)}</span><span className="max-lg:col-span-2 max-lg:col-start-2 lg:text-end"><Pill tone={TONE[s.state]}>{says(t)}</Pill></span></Link></li>); })}</ul>;
  const RuleForm = ({ r }: { r: TaxRule | null }) => (
    <form action={saveTaxRule} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{r && <input type="hidden" name="id" value={r.id} />}
      <Field label={tx('Name')} required wide><input name="name" required maxLength={160} defaultValue={r?.name ?? ''} className="input" /></Field>
      <Field label={tx('How often')}><select name="freq" defaultValue={r?.freq ?? 'month'} className="input">{Object.entries(TAX_FREQ).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label={tx('Day of the month')} hint={tx('0 = the last day. A weekend or a holiday moves to the next working day')}><input name="day" inputMode="numeric" defaultValue={numberInput(r?.day ?? 0)} className="input" /></Field>
      <Field label={tx('Months after the period')} hint={tx('Monthly and quarterly: 1 = the next month')}><input name="after" inputMode="numeric" defaultValue={numberInput(r?.after ?? 1)} className="input" /></Field>
      <Field label={tx('Month, if once a year')}><select name="due_month" defaultValue={r?.due_month ?? 1} className="input">{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{monthName(i + 1)}</option>)}</select></Field>
      <Field label={tx('Where the amount comes from')}><select name="source" defaultValue={r?.source ?? 'manual'} className="input">{Object.entries(TAX_SOURCE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label={tx('Account it is paid from in the books')} hint={tx('e.g. 360, 361, 193')}><input name="account" defaultValue={r?.account ?? '360'} className="input" /></Field>
      <Field label={tx('Asked for since')} hint={tx('Nothing due before this day is shown')}><DateField name="since" defaultValue={r?.since ?? today} /></Field>
      <div className="space-y-2 self-end text-[13px]"><label className="flex items-center gap-2"><input type="checkbox" name="pays" defaultChecked={r?.pays ?? true} />{tx('There is something to pay')}</label><label className="flex items-center gap-2"><input type="checkbox" name="prior" defaultChecked={r?.prior ?? false} />{tx('It is for the year before')}</label><label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={r?.active ?? true} />{tx('In use')}</label></div>
      <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>);
  return (
    <div>
      {head(<><form className="flex items-center gap-2"><select name="y" defaultValue={year ?? ''} aria-label={tx('Year')} className="input !w-40"><option value="">{tx('Now')}</option>{Array.from({ length: 6 }, (_, i) => String(Number(today.slice(0, 4)) + 1 - i)).map((y) => <option key={y}>{y}</option>)}</select><button className="btn-ghost">{tx('Show')}</button></form>{can && <Link href={url({ rules: '1' })} scroll={false} className="btn-ghost">{tx('Lines of the calendar')}</Link>}</>)}
      <div className="space-y-4 p-4 sm:p-6">
        {!year && <StatGrid>
          <Stat label={tx('Next one')} value={first ? says(first) : '—'} icon={CalendarClock} tone={first && st(first).days <= 3 ? 'warn' : undefined} sub={first ? `${name(first)} · ${periodName(first.freq, first.period)}` : tx('nothing is due')} />
          <Stat label={tx('To pay in 30 days')} value={shortMoney(soon.reduce((a, t) => a + (t.amount ?? 0), 0))} icon={Wallet} sub={tx('TRY, {n} payments', { n: soon.length })} href="/app/cost/cash-weeks?c=TRY" />
          <Stat label={tx('Past its day')} value={late.length} icon={AlarmClock} tone={late.length ? 'danger' : 'ok'} sub={late.length ? tx('late interest runs every day') : tx('nothing is late')} />
          <Stat label={tx('Paid in the last 60 days')} value={shortMoney(paid.reduce((a, t) => a + (t.amount ?? 0), 0))} icon={CircleCheck} sub={tx('TRY, {n} payments', { n: paid.length })} />
        </StatGrid>}
        {!year && late.length > 0 && <Section title={tx('Past its day')} n={late.length} pad={false}><Rows of={late} /></Section>}
        {months.map((m) => { const of = shown(m), need = of.filter((t) => t.pays && !t.paid_on); return of.length ? <Section key={m} title={monthLabel(m)} n={of.length} pad={false} sub={need.length ? tx('{a} TRY still to pay', { a: fmtNum(need.reduce((a, t) => a + (t.amount ?? 0), 0)) }) : undefined}><Rows of={of} /></Section> : null; })}
        {!list.length && <div className="card"><Empty title={tx('No line in the calendar')} text={tx('Add the returns and payments your company has.')} action={can ? <Link href={url({ rule: 'new' })} scroll={false} className="btn-gold">{tx('Add a line')}</Link> : undefined} /></div>}
      </div>

      {sel && !sp.rules && !sp.rule && <SidePanel title={name(sel)} sub={`${periodName(sel.freq, sel.period)} · ${tx('due {d}', { d: fmtDay(sel.due_on) })}`} close={url({})}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2"><Pill tone={TONE[st(sel).state]}>{says(sel)}</Pill>{sel.booked && <Pill tone="ok">{tx('in the books')}</Pill>}</div>
          {can ? <form key={`${sel.amount}${sel.filed_on}${sel.paid_on}`} action={saveTax} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="rule" value={sel.rule_id} /><input type="hidden" name="period" value={sel.period} /><input type="hidden" name="back" value={here} />
            {sel.pays && <Field label={tx('Amount (TRY)')} wide hint={sel.guess && sel.amount !== null ? (sel.source === 'manual' ? undefined : tx('Counted by the application: {s}. Write the declared one if it differs.', { s: TAX_SOURCE[sel.source] })) : undefined}><input name="amount" inputMode="decimal" defaultValue={sel.guess && sel.ends >= today ? '' : amountInput(sel.amount, 6)} className="input text-end" /></Field>}
            <Field label={tx('Day it was sent')}><DateField name="filed" max={today} defaultValue={sel.filed_on ?? ''} /></Field>
            {sel.pays && <Field label={tx('Paid on')}><DateField name="paid" max={today} defaultValue={sel.paid_on ?? ''} /></Field>}
            {sel.pays && <Field label={tx('From which account')} wide><Select name="account" defaultValue={sel.cash_account_id ?? tillFor(tills, 'TRY')?.id} className="input">{tills.filter((t) => t.currency === 'TRY').map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>}
            <Field label={tx('Another due day')} hint={tx('Only when the tax office moved it')}><DateField name="due" defaultValue={sel.moved ? sel.due_on : ''} /></Field>
            <Field label={tx('Note')}><input name="note" maxLength={500} defaultValue={sel.note ?? ''} className="input" /></Field>
            {sel.pays && <label className="flex items-start gap-2 text-[13px] sm:col-span-2"><input type="checkbox" name="book" defaultChecked className="mt-0.5" /><span>{sel.source === 'vat' ? tx('Make the entries as well: accounts 191 and 391 are closed when it is sent, the debt when it is paid') : tx('Make the bank entry as well when it is paid')}</span></label>}
            <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
            : <dl className="grid grid-cols-2 gap-2 text-[13px]"><dt className="text-muted">{tx('Amount')}</dt><dd className="text-end">{amount(sel)}</dd><dt className="text-muted">{tx('Day it was sent')}</dt><dd className="text-end">{sel.filed_on ? fmtDay(sel.filed_on) : '—'}</dd><dt className="text-muted">{tx('Paid on')}</dt><dd className="text-end">{sel.paid_on ? fmtDay(sel.paid_on) : '—'}</dd></dl>}
          <Section title={tx('Files')} sub={tx('The return, the accrual slip and the bank receipt')}>{item ? <Files supabase={supabase} type="acc_tax" id={item.id} back={here} can={can} /> : <p className="text-[13px] text-muted">{tx('Save it once, then add the files.')}</p>}</Section>
        </div></SidePanel>}

      {can && (sp.rules || sp.rule) && <SidePanel wide title={sp.rule ? (rule ? rule.name : tx('Add a line')) : tx('Lines of the calendar')} sub={sp.rule ? undefined : tx('The days are set by law and change. Check them once a year with your accountant.')} close={sp.rule ? url({ rules: '1' }) : url({})} actions={sp.rule ? undefined : <Link href={url({ rule: 'new' })} scroll={false} className="btn-gold">{tx('Add a line')}</Link>}>
        {sp.rule ? <RuleForm r={rule ?? null} /> : <ul className="divide-y divide-border/60">{rules.map((r) => <li key={r.id}><Link href={url({ rule: r.id })} scroll={false} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-1 py-2.5 text-[13px] hover:text-gold ${r.active ? '' : 'opacity-60'}`}><span className="min-w-0"><b className="block truncate font-medium">{name(r)}</b><span className="block text-[12px] text-muted">{TAX_FREQ[r.freq]} · {whenDue(r, monthName)}{r.source !== 'manual' ? ` · ${TAX_SOURCE[r.source]}` : ''}</span></span>{!r.active && <Pill>{tx('not in use')}</Pill>}</Link></li>)}</ul>}
      </SidePanel>}
    </div>
  );
}
