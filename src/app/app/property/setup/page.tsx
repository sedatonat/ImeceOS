import Link from 'next/link';
import DateField from '@/components/DateField';
import { Empty, Field, Section, Select, SidePanel } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { loadPeople } from '@/lib/claims-server';
import { monthLabel } from '@/lib/finance';
import { fmtDay, fmtNum, amountInput } from '@/lib/format';
import { BUILDING_KIND, monthsLater, UNIT_KIND, type Building } from '@/lib/property';
import { loadBuildings, loadCash, loadProjects, loadRates, loadSettings, loadUnits } from '@/lib/property-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { PeopleSelect, ProjectSelect } from '../../contracts/parts';
import { addUnits, reprice, saveBuilding, saveRate, saveSettings } from '../actions';
import { numberInput } from '@/lib/number';

type SP = { b?: string; new?: string };
const CURRENCIES = ['TRY', 'USD', 'EUR', 'GBP', 'RUB'];

/** Buildings, their units, prices, the limits of the sales team and the legal rates. */
export default async function Setup(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst(), [buildings, rights, units, people, projects, set, rates, cash] = await Promise.all([loadBuildings(supabase), loadRights(supabase, 'property'), loadUnits(supabase), loadPeople(supabase), loadProjects(supabase), loadSettings(supabase), loadRates(supabase), loadCash(supabase)]);
  const cur = buildings.of(sp.b), edit = rights.has('property.units.change'), rules = rights.has('property.setup.change'), mine = cur ? units.filter((u) => u.building_id === cur.id) : [], blocks = [...new Set(mine.map((u) => u.block).filter(Boolean))].sort(), layouts = [...new Set(mine.map((u) => u.layout).filter(Boolean))].sort() as string[];
  const of = (b: Building) => units.filter((u) => u.building_id === b.id), avg = (l: typeof units) => { const x = l.filter((u) => u.list_price && u.gross_m2); return x.length ? x.reduce((a, u) => a + Number(u.list_price), 0) / x.reduce((a, u) => a + Number(u.gross_m2), 0) : null; };
  const BuildingForm = ({ b }: { b: Building | null }) => (
    <form action={saveBuilding} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{b && <input type="hidden" name="id" value={b.id} />}
      <Field label={tx('Name')} required wide><input name="name" required maxLength={80} defaultValue={b?.name} className="input" /></Field><Field label={tx('Kind')}><Select name="kind" defaultValue={b?.kind ?? 'housing'} className="input">{Object.entries(BUILDING_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field><Field label={tx('Place')}><input name="place" maxLength={160} defaultValue={b?.place ?? ''} className="input" /></Field>
      <Field label={tx('Built by our project')} hint={tx('While it is being built: warns when a promised day is before the site finishes')}><ProjectSelect list={projects.list} value={b?.project_id} /></Field><Field label={tx('Occupancy permit on')} hint={tx('Leave it empty until the building is finished')}><DateField name="occupancy_on" defaultValue={b?.occupancy_on ?? ''} /></Field>
      <Field label={tx('Country')} hint={tx('Two letters, for the legal rate of a raise')}><input name="country" maxLength={2} pattern="[A-Za-z]{2}" defaultValue={b?.country ?? 'TR'} className="input uppercase" /></Field><Field label={tx('Currency')}><Select name="currency" defaultValue={b?.currency ?? 'TRY'} className="input">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
      <Field label={tx('Who looks after it')} hint={tx('Is reminded of raises and ending leases')}><PeopleSelect name="manager_id" list={people.list} value={b?.manager_id} /></Field><Field label={tx('Note')}><input name="note" maxLength={500} defaultValue={b?.note ?? ''} className="input" /></Field>
      {b && <label className="flex min-h-[44px] items-center gap-2 text-[13px] sm:col-span-2"><input type="checkbox" name="is_active" defaultChecked={b.is_active} className="h-4 w-4" />{tx('Show this building on the unit board')}</label>}<button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>);
  return (
    <div>
      <PageTitle title={tx('Property set-up')} sub={tx('Buildings, units, prices, and the rules the sales team works with')}>{edit && <Link href="/app/property/setup?new=1" scroll={false} className="btn-gold">{tx('Add a building')}</Link>}</PageTitle>
      <div className="grid grid-cols-1 items-start gap-4 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Section title={tx('Buildings')} pad={false} className="xl:col-span-2">
          {buildings.list.length ? <ul className="divide-y divide-border/60">{buildings.list.map((b) => { const l = of(b), p = avg(l); return (
            <li key={b.id}><Link href={`/app/property/setup?b=${b.id}`} scroll={false} className={`grid grid-cols-1 items-center gap-x-5 gap-y-1 px-4 py-2.5 text-[13px] hover:bg-gold/5 sm:grid-cols-[minmax(0,1fr)_110px_190px_190px] ${cur?.id === b.id ? 'bg-gold/10' : ''}`}><span className="min-w-0"><span className="block text-[14px] font-medium">{b.name}{!b.is_active && <span className="font-normal text-muted"> · {tx('hidden')}</span>}</span><span className="block truncate text-[12px] text-muted">{[BUILDING_KIND[b.kind], b.place, b.project_id ? projects.of(b.project_id)?.name : null].filter(Boolean).join(' · ')}</span></span><span className="tabular-nums">{tx('{n} units', { n: l.length })}</span><span className="tabular-nums text-muted">{p ? tx('list {a} {c} per m²', { a: fmtNum(p), c: b.currency }) : ''}</span><span className="text-muted">{b.occupancy_on ? tx('finished on {d}', { d: fmtDay(b.occupancy_on) }) : tx('still being built')}</span></Link></li>); })}</ul>
            : <Empty title={tx('No building yet')} text={tx('Add the first one, then its units floor by floor.')} />}
        </Section>

        <Section title={tx('Rules')} sub={tx('The database checks these on every sale and lease')}>
          <form action={saveSettings}><fieldset disabled={!rules} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={tx('Highest discount without asking (%)')}><input name="max_discount" inputMode="decimal" required defaultValue={amountInput(set.max_discount, 6)} className="input" /></Field><Field label={tx('Days a unit is held')}><input name="hold_days" type="number" min={1} max={90} required defaultValue={set.hold_days} className="input" /></Field>
            <Field label={tx('Days to give up freely')} hint={tx('Homes sold before they are built')}><input name="withdraw_days" type="number" min={0} max={90} required defaultValue={set.withdraw_days} className="input" /></Field><Field label={tx('Latest handover (months)')} hint={tx('From the signing')}><input name="delivery_months" type="number" min={1} max={120} required defaultValue={set.delivery_months} className="input" /></Field>
            <Field label={tx('Days to give money back')}><input name="refund_days" type="number" min={1} max={365} required defaultValue={set.refund_days} className="input" /></Field><Field label={tx('Usual deposit (rents)')}><input name="deposit_months" inputMode="decimal" required defaultValue={amountInput(set.deposit_months, 6)} className="input" /></Field>
            <div className="sm:col-span-2"><p className="mb-1.5 text-[12px] font-medium text-muted">{tx('What is kept when a buyer steps back later')}</p><div className="grid grid-cols-[minmax(0,84px)_repeat(4,minmax(0,1fr))] sm:grid-cols-[minmax(0,130px)_repeat(4,minmax(0,1fr))] items-center gap-x-2 gap-y-1.5 text-[12px] text-muted"><span>{tx('Until month')}</span>{[0, 1, 2, 3].map((i) => <input key={i} name={`month${i}`} inputMode="numeric" aria-label={`${tx('Until month')} ${i + 1}`} defaultValue={numberInput(set.keep_steps[i]?.[0])} className="input !px-1.5 tabular-nums" />)}
              <span>{tx('Share of the price (%)')}</span>{[0, 1, 2, 3].map((i) => <input key={i} name={`share${i}`} inputMode="decimal" aria-label={`${tx('Share of the price (%)')} ${i + 1}`} defaultValue={amountInput(set.keep_steps[i]?.[1], 6)} className="input !px-1.5 tabular-nums" />)}</div></div>
            <Field label={tx('Write payments in accounting from')} hint={tx('Empty: payments are kept only here')}><DateField name="books_from" defaultValue={set.books_from ?? ''} /></Field><Field label={tx('Usual bank account')}><Select name="cash_account_id" defaultValue={set.cash_account_id ?? ''} className="input"><option value="">—</option>{cash.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            {rules && <button className="btn-ghost sm:col-span-2">{tx('Save the rules')}</button>}</fieldset></form>
        </Section>

        <Section title={tx('Highest legal raise of a rent')} sub={tx('The twelve-month average of consumer prices, by the month the lease is renewed in')}>
          {rules && <form action={saveRate} className="mb-3 grid grid-cols-2 items-end gap-2 sm:grid-cols-[64px_118px_84px_minmax(0,1fr)_auto]"><Field label={tx('Country')}><input name="country" maxLength={2} defaultValue="TR" className="input uppercase" /></Field><Field label={tx('Month')}><select name="month" required defaultValue={today.slice(0, 7)} className="input">{Array.from({ length: 25 }, (_, i) => monthsLater(`${today.slice(0, 7)}-01`, 1 - i).slice(0, 7)).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></Field><Field label="%"><input name="pct" inputMode="decimal" required className="input" /></Field><Field label={tx('Source')}><input name="source" maxLength={200} defaultValue={rates[0]?.source ?? ''} className="input" /></Field><button className="btn-ghost">{tx('Save')}</button></form>}
          <ul className="grid grid-cols-2 gap-x-6 text-[13px] sm:grid-cols-3">{rates.slice(0, 24).map((r) => <li key={r.country + r.month} className="flex justify-between gap-2 border-b border-border/60 py-1.5"><span className="text-muted">{r.country !== 'TR' && `${r.country} · `}{monthLabel(r.month.slice(0, 7))}</span><span className="tabular-nums">{tx('{n}%', { n: fmtNum(r.pct, 2) })}</span></li>)}</ul>
          {rates[0] && rates[0].month < `${today.slice(0, 7)}-01` && <p className="mt-3 text-[13px] text-warn">{tx('The rate of {m} is missing. It is published at the beginning of the month.', { m: monthLabel(today.slice(0, 7)) })}</p>}
        </Section>
      </div>

      {sp.new && edit && <SidePanel title={tx('Add a building')} close="/app/property/setup"><BuildingForm b={null} /></SidePanel>}
      {cur && !sp.new && <SidePanel wide title={cur.name} sub={tx('{n} units', { n: mine.length })} close="/app/property/setup"><div className="space-y-6">
        {edit && <details open={!mine.length} className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-[13px] font-semibold">{tx('Add units floor by floor')}</summary>
          <form action={addUnits} className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4"><input type="hidden" name="building_id" value={cur.id} />
            <Field label={tx('Building block')}><input name="block" maxLength={20} placeholder="A" className="input" /></Field><Field label={tx('From floor')}><input name="from" type="number" required min={-5} max={120} defaultValue={1} className="input" /></Field><Field label={tx('To floor')}><input name="to" type="number" required min={-5} max={120} defaultValue={5} className="input" /></Field><Field label={tx('First door no.')}><input name="first" type="number" min={1} defaultValue={1} className="input" /></Field>
            <Field label={tx('Kind')}><select name="kind" defaultValue={cur.kind === 'office' ? 'office' : cur.kind === 'retail' ? 'shop' : cur.kind === 'warehouse' ? 'warehouse' : 'flat'} className="input">{Object.entries(UNIT_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field><Field label={tx('Offered for')}><select name="offer" defaultValue={cur.kind === 'housing' ? 'sale' : 'rent'} className="input"><option value="sale">{tx('For sale')}</option><option value="rent">{tx('For rent')}</option><option value="none">{tx('Nobody, we use it')}</option></select></Field>
            <div className="col-span-2 sm:col-span-4"><p className="mb-1.5 text-[12px] text-muted">{tx('One line for each door on a floor. Every floor gets the same doors; you can change a unit afterwards.')}</p>
              <div className="grid grid-cols-5 gap-1.5 text-[11px] text-muted"><span>{tx('Room layout')}</span><span>{tx('Gross m²')}</span><span>{tx('Net m²')}</span><span>{tx('List price')}</span><span>{tx('Asking rent')}</span>{[0, 1, 2, 3, 4, 5].map((i) => [['layout', tx('Room layout')], ['gross', tx('Gross m²')], ['net', tx('Net m²')], ['price', tx('List price')], ['rent', tx('Asking rent')]].map(([k, l]) => <input key={k + i} name={k} aria-label={`${l} ${i + 1}`} inputMode={k === 'layout' ? undefined : 'decimal'} placeholder={i === 0 && k === 'layout' ? '2+1' : undefined} className="input" />))}</div></div>
            <button className="btn-gold col-span-2 sm:col-span-4">{tx('Add the units')}</button></form></details>}
        {edit && mine.length > 0 && <details className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-[13px] font-semibold">{tx('New prices for what is still free')}</summary>
          <form action={reprice} className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3"><input type="hidden" name="building_id" value={cur.id} /><input type="hidden" name="back" value={`/app/property/setup?b=${cur.id}`} />
            <Field label={tx('Which price')}><select name="what" defaultValue={cur.kind === 'housing' ? 'price' : 'rent'} className="input"><option value="price">{tx('List price')}</option><option value="rent">{tx('Asking rent')}</option></select></Field><Field label={tx('By how much')}><select name="how" defaultValue="pct" className="input"><option value="pct">{tx('by a percentage')}</option><option value="m2">{tx('to an amount per m²')}</option></select></Field><Field label={tx('Value')} hint={tx('−5 lowers by five percent')}><input name="value" required inputMode="decimal" className="input" /></Field>
            <Field label={tx('Only block')}><select name="block" defaultValue="" className="input"><option value="">{tx('Any block')}</option>{blocks.map((b) => <option key={b}>{b}</option>)}</select></Field><Field label={tx('Only layout')}><select name="layout" defaultValue="" className="input"><option value="">{tx('Every layout')}</option>{layouts.map((l) => <option key={l}>{l}</option>)}</select></Field><button className="btn-ghost self-end">{tx('Set the new prices')}</button>
            <p className="col-span-2 text-[12px] text-muted sm:col-span-3">{tx('Sold, rented and held units keep their price.')}</p></form></details>}
        <fieldset disabled={!edit}><BuildingForm b={cur} /></fieldset>
        <Link href={`/app/property?b=${cur.id}`} className="inline-block text-[13px] text-gold hover:underline">{tx('Open the unit board')} →</Link>
      </div></SidePanel>}
    </div>);
}
