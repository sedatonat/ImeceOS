import Link from 'next/link';
import { Building2, CircleAlert, Hourglass, KeyRound, Tag } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import { Field, Pill, Props, Section, SidePanel, Stat, StatGrid, MoreFields, Select } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { addDays, dayDiff } from '@/lib/claims';
import { amountInput, fmtDay, fmtNum } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { monthsLater, pctPaid, STATE_NAME, STATES, UNIT_KIND, unitName, BUILDING_KIND, type BoardRow, type State } from '@/lib/property';
import { lowestOf } from '@/lib/floor';
import { loadFloors } from '@/lib/floor-server';
import { loadBoard, loadBuildings, loadFinish, loadMoney, loadProjects, loadSettings, loadUnits } from '@/lib/property-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PageTitle } from '../supply-chain/PageTitle';
import { changeHold, holdUnit, removeUnit, rentOut, saveUnit } from './actions';
import { BuildingPick, Facade, NoBuilding, Split, STATE_TONE, Strip, sums } from './parts';
import SaleForm from './SaleForm';

type SP = { b?: string; u?: string; show?: State; do?: string };

/** Which unit is free, held, sold or rented: a building seen from the front. */
export default async function Units(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst(), [buildings, rights, board, units] = await Promise.all([loadBuildings(supabase), loadRights(supabase, 'property'), loadBoard(supabase), loadUnits(supabase)]);
  const cur = buildings.of(sp.b), sees = rights.has('property.deals.view'), money = sees ? await loadMoney(supabase) : new Map();
  const at = new Map(board.map((r) => [r.unit_id, r])), mine = units.filter((u) => (cur ? u.building_id === cur.id : buildings.live.some((b) => b.id === u.building_id))), stateOf = (id: string): State => at.get(id)?.state ?? 'own';
  const of = (s: State, list = mine) => list.filter((u) => stateOf(u.id) === s), sale = of('for_sale'), rent = of('for_rent'), leaving = of('leaving'), held = of('held'), sum = (l: typeof units, k: 'list_price' | 'list_rent') => sums(l.map((u) => [buildings.of(u.building_id)?.currency ?? 'TRY', Number(u[k] ?? 0)]));
  const ranOut = held.filter((u) => (at.get(u.id)?.until_on ?? today) < today), late = mine.flatMap((u) => { const r = at.get(u.id), m = money.get(r?.sale_id ?? r?.lease_id ?? ''); return m && m.late > 0.5 ? [[buildings.of(u.building_id)?.currency ?? 'TRY', m.late] as [string, number]] : []; });
  const coin = cur?.currency ?? 'TRY', url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ b: cur?.id, show: sp.show, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/property${x.size ? `?${x}` : ''}`; };
  const unit = cur ? mine.find((u) => u.id === sp.u) : undefined, row = unit && at.get(unit.id), s = unit ? stateOf(unit.id) : null, deal = row && money.get(row.sale_id ?? row.lease_id ?? ''), empty = unit?.free_since ? dayDiff(row?.since ?? unit.free_since, today) : null;
  const can = { edit: rights.has('property.units.change'), hold: rights.has('property.holds.change'), sell: rights.has('property.sales.change'), rent: rights.has('property.leases.change') }, sellable = s === 'for_sale' || (s === 'held' && unit?.offer !== 'rent'), rentable = s === 'for_rent' || (s === 'for_sale' && !!cur?.occupancy_on && cur.occupancy_on <= today) || (s === 'held' && unit?.offer === 'rent');
  const forming = !!unit && ((sp.do === 'sell' && can.sell && sellable) || (sp.do === 'rent' && can.rent && rentable));
  const [set, hold, projects, finish, firms] = await Promise.all([unit ? loadSettings(supabase) : null, row?.hold_id ? supabase.from('re_holds').select('id, person, phone, until_on, note').eq('id', row.hold_id).maybeSingle().then((r) => r.data) : null, cur?.project_id ? loadProjects(supabase) : null, cur?.project_id ? loadFinish(supabase) : null,
    forming && sp.do === 'sell' ? supabase.from('vendors').select('id, name').eq('vendor_type', 'subcontractor').neq('status', 'candidate').order('name').then((r) => (r.data ?? []) as { id: string; name: string }[]) : []]);
  const answer = unit && cur && sellable && unit.list_price && rights.has('property.floor.view') ? (await loadFloors(supabase, today)).find((r) => r.x.building_id === cur.id)?.a : null, floor = answer ? { low: lowestOf(unit!.list_price, answer.goalRate)!, bare: lowestOf(unit!.list_price, answer.bareRate)! } : null;
  const job = cur?.project_id ? projects?.of(cur.project_id) : null, ends = (cur?.project_id && finish?.get(cur.project_id)) || null, unfinished = !!cur && (!cur.occupancy_on || cur.occupancy_on > today);
  const counts = (list: typeof units) => STATES.map((k) => ({ k, n: list.filter((u) => stateOf(u.id) === k).length })).filter((x) => x.n);
  return (
    <div>
      <PageTitle title={tx('Flats and offices')} sub={cur ? [cur.place, job ? `${job.job_no} · ${job.name}` : null, unfinished ? tx('still being built') : tx('finished on {d}', { d: fmtDay(cur.occupancy_on) })].filter(Boolean).join(' · ') : tx('What is free, held, sold and rented in every building')}>
        <BuildingPick buildings={buildings} cur={cur?.id} />
        {can.edit && <Link href={cur ? `/app/property/setup?b=${cur.id}` : '/app/property/setup'} className="btn-ghost">{tx('Units and prices')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!buildings.list.length ? <NoBuilding can={can.edit} /> : <>
          <StatGrid>
            <Stat label={tx('Free for sale')} value={sale.length} icon={Tag} tone={sale.length ? undefined : 'muted'} sub={sale.length ? tx('list price {a} in total', { a: sum(sale, 'list_price') }) : of('sold').length ? tx('nothing left to sell') : tx('nothing is for sale here')} />
            <Stat label={tx('Free for rent')} value={rent.length} icon={KeyRound} tone={rent.length ? 'warn' : of('rented').length ? 'ok' : 'muted'} sub={[rent.length ? tx('{a} a month is not coming in', { a: sum(rent, 'list_rent') }) : null, leaving.length ? tx('{n} tenants are leaving', { n: leaving.length }) : null].filter(Boolean).join(' · ') || (of('rented').length ? tx('everything is rented') : tx('nothing is for rent here'))} />
            <Stat label={tx('Held for somebody')} value={held.length} icon={Hourglass} tone={ranOut.length ? 'danger' : undefined} sub={ranOut.length ? tx('{n} of them ran out', { n: ranOut.length }) : held.length ? tx('all within their time') : tx('nobody is waiting')} />
            {sees ? <Stat label={tx('Late payments')} value={late.length ? sums(late) : 0} icon={CircleAlert} tone={late.length ? 'danger' : 'ok'} sub={late.length ? tx('{n} buyers and tenants', { n: late.length }) : tx('everybody has paid')} href={`/app/property/money${cur ? `?b=${cur.id}` : ''}`} />
              : <Stat label={tx('Flats and offices')} value={mine.length} icon={Building2} sub={tx('{n} are taken', { n: mine.length - sale.length - rent.length - leaving.length - held.length })} />}
          </StatGrid>

          {!cur && <Section title={tx('Buildings')} sub={tx('Choose a building to see its units')} pad={false}>
            <ul className="divide-y divide-border/60">{buildings.live.map((b) => { const l = units.filter((u) => u.building_id === b.id), c = counts(l), free = l.filter((u) => ['for_sale', 'for_rent', 'leaving'].includes(stateOf(u.id))).length; return (
              <li key={b.id}><Link href={`/app/property?b=${b.id}`} className="grid grid-cols-1 items-center gap-x-5 gap-y-2 px-4 py-3 hover:bg-gold/5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_250px]">
                <span className="min-w-0"><span className="block text-[14px] font-medium">{b.name}</span><span className="block truncate text-[12px] text-muted">{[BUILDING_KIND[b.kind], b.place].filter(Boolean).join(' · ')}</span></span>
                <span><Split counts={c} /><span className="mt-1.5 flex flex-wrap gap-x-3 text-[12px] text-muted">{c.map((x) => <span key={x.k} className="inline-flex items-center gap-1.5"><Strip s={x.k} />{STATE_NAME[x.k]} {x.n}</span>)}</span></span>
                <span className="grid grid-cols-2 gap-3 text-[13px] tabular-nums"><span>{tx('{n} units', { n: l.length })}</span><span className={free ? 'text-ink' : 'text-muted'}>{free ? tx('{n} free', { n: free }) : tx('nothing free')}</span></span></Link></li>); })}</ul>
          </Section>}

          {cur && <Section title={cur.name} sub={tx('What stands out is still free, what is pressed in is taken. Click a unit to hold, sell or rent it.')} action={can.edit && !mine.length && <Link href={`/app/property/setup?b=${cur.id}`} className="btn-gold">{tx('Add units')}</Link>}>
            <nav aria-label={tx('Show only')} className="mb-4 flex flex-wrap gap-2 text-[12px]">{counts(mine).map((x) => <Link key={x.k} href={url({ show: sp.show === x.k ? undefined : x.k })} scroll={false} aria-pressed={sp.show === x.k} className={`inline-flex min-h-[32px] items-center gap-2 rounded-lg border px-2.5 ${sp.show === x.k ? 'border-gold bg-gold/10 font-semibold' : 'border-border text-muted hover:text-ink'}`}><Strip s={x.k} />{STATE_NAME[x.k]}<span className="tabular-nums">{x.n}</span></Link>)}</nav>
            <Facade building={cur} units={mine} board={at} money={money} show={sp.show} on={unit?.id} href={(u) => url({ u })} />
          </Section>}
        </>}
      </div>

      {unit && cur && s && !forming && sp.do !== 'edit' && (
        <SidePanel title={`${unitName(unit)} · ${unit.layout ?? UNIT_KIND[unit.kind]}`} sub={cur.name} close={url({ u: undefined })}>
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3"><Pill tone={STATE_TONE[s]}>{STATE_NAME[s]}</Pill>{row?.who && <span className="text-[14px] font-medium">{row.who}</span>}</div>
            {(sellable || rentable || s === 'leaving') && <div className="flex flex-wrap gap-2">
              {sellable && can.sell && <Link href={url({ u: unit.id, do: 'sell' })} scroll={false} className="btn-gold">{tx('Sell')}</Link>}
              {rentable && can.rent && <Link href={url({ u: unit.id, do: 'rent' })} scroll={false} className={sellable ? 'btn-ghost' : 'btn-gold'}>{tx('Rent out')}</Link>}</div>}
            {row?.sale_id && <Link href={`/app/property/sales?id=${row.sale_id}`} className="block rounded-xl border border-border bg-canvas px-3 py-2.5 text-[13px] hover:text-gold">{tx('Signed on {d}', { d: fmtDay(row.since) })} · {tx('{p}% paid', { p: pctPaid(deal) })}{deal && deal.late > 0.5 && <span className="text-danger"> · {tx('{a} late', { a: fmtNum(deal.late, 0) })}</span>}<span className="mt-1 block font-medium">{tx('Open the sale')} →</span></Link>}
            {row?.lease_id && <Link href={`/app/property/rents?id=${row.lease_id}`} className="block rounded-xl border border-border bg-canvas px-3 py-2.5 text-[13px] hover:text-gold">{s === 'leaving' ? tx('The tenant leaves on {d}.', { d: fmtDay(row.until_on) }) : tx('Tenant since {a}, the lease runs until {b}', { a: fmtDay(row.since), b: fmtDay(row.until_on) })}{deal && deal.late > 0.5 && <span className="text-danger"> · {tx('{a} late', { a: fmtNum(deal.late, 0) })}</span>}<span className="mt-1 block font-medium">{tx('Open the lease')} →</span></Link>}
            <Props rows={[[tx('Floor area'), [unit.gross_m2 && tx('{n} m² gross', { n: fmtNum(unit.gross_m2, 0) }), unit.net_m2 && tx('{n} m² net', { n: fmtNum(unit.net_m2, 0) })].filter(Boolean).join(' · ') || '—'], ...(unit.list_price ? [[tx('List price'), `${fmtNum(unit.list_price, 0)} ${coin}${unit.gross_m2 ? ` · ${tx('{a} per m²', { a: fmtNum(unit.list_price / unit.gross_m2, 0) })}` : ''}`] as [string, string]] : []), ...(floor ? [[tx('Lowest price'), floor.low > 0 ? tx('{a} {c} · without profit {b}', { a: fmtNum(floor.low, 0), c: coin, b: floor.bare > 0 ? fmtNum(floor.bare, 0) : tx('free') }) : tx('free: cost and profit are already in')] as [string, string]] : []), ...(unit.list_rent ? [[tx('Asking rent'), `${fmtNum(unit.list_rent, 0)} ${coin}${unit.gross_m2 ? ` · ${tx('{a} per m²', { a: fmtNum(unit.list_rent / unit.gross_m2, 0) })}` : ''}`] as [string, string]] : []),
              ...(['for_sale', 'for_rent'].includes(s) && empty !== null ? [[tx('Free since'), `${fmtDay(row?.since ?? unit.free_since)} · ${tx('{n} days', { n: empty })}`] as [string, string]] : []), ...(unit.note ? [[tx('Note'), unit.note] as [string, string]] : [])]} />
            {hold && <div className="space-y-3 rounded-xl border border-gold/50 p-3 text-[13px]"><p>{tx('Held for {n} until {d}', { n: hold.person, d: fmtDay(hold.until_on) })}{hold.until_on < today && <span className="text-danger"> · {tx('the time is up')}</span>}{hold.phone && <> · <a href={`tel:${hold.phone.replace(/[^\d+]/g, '')}`} className="text-gold hover:underline">{hold.phone}</a></>}{hold.note && <span className="block text-muted">{hold.note}</span>}</p>
              {can.hold && <div className="flex flex-wrap items-end gap-2"><form action={changeHold} className="flex items-end gap-2"><input type="hidden" name="id" value={hold.id} /><input type="hidden" name="back" value={url({ u: unit.id })} /><Field label={tx('Keep it until')}><DateField name="until_on" required defaultValue={addDays(hold.until_on < today ? today : hold.until_on, set?.hold_days ?? 7)} /></Field><button className="btn-ghost">{tx('Keep')}</button></form>
                <form action={changeHold}><input type="hidden" name="id" value={hold.id} /><input type="hidden" name="what" value="drop" /><input type="hidden" name="back" value={url({ u: unit.id })} /><button className="btn-ghost">{tx('Free it again')}</button></form></div>}</div>}
            {can.hold && (s === 'for_sale' || s === 'for_rent') && <form action={holdUnit} className="grid grid-cols-1 gap-3 rounded-xl border border-border p-3 sm:grid-cols-2"><p className="text-[13px] font-semibold sm:col-span-2">{tx('Hold it for somebody')}</p><input type="hidden" name="unit_id" value={unit.id} /><input type="hidden" name="back" value={url({ u: unit.id })} />
              <Field label={tx('Name')} required><input name="person" required maxLength={160} className="input" /></Field><Field label={tx('Phone')}><input name="phone" type="tel" maxLength={40} className="input" /></Field><Field label={tx('Until')}><DateField name="until_on" defaultValue={addDays(today, set?.hold_days ?? 7)} /></Field><Field label={tx('Note')}><input name="note" maxLength={500} className="input" /></Field><button className="btn-ghost sm:col-span-2">{tx('Hold the unit')}</button></form>}
            {can.edit && <Link href={url({ u: unit.id, do: 'edit' })} scroll={false} className="inline-block text-[13px] text-gold hover:underline">{tx('Change the unit or its price')}</Link>}
          </div>
        </SidePanel>)}

      {unit && cur && forming && sp.do === 'sell' && set && (
        <SidePanel wide title={tx('Sell {u}', { u: unitName(unit) })} sub={`${cur.name}${unit.layout ? ` · ${unit.layout}` : ''}${unit.gross_m2 ? ` · ${fmtNum(unit.gross_m2, 0)} m²` : ''}`} close={url({ u: unit.id })}>
          <SaleForm unit={unit.id} list={unit.list_price} currency={coin} m2={unit.gross_m2} today={today} person={hold?.person} phone={hold?.phone ?? undefined} prepaid={unfinished} hand={ends ? monthsLater(ends, 1) : null} finish={ends} set={{ max_discount: set.max_discount, withdraw_days: cur.kind === 'housing' ? set.withdraw_days : 0, delivery_months: set.delivery_months }} decide={rights.has('property.sales.decide')} firms={firms ?? []} floor={floor} />
        </SidePanel>)}

      {unit && cur && forming && sp.do === 'rent' && set && (
        <SidePanel wide title={tx('Rent out {u}', { u: unitName(unit) })} sub={cur.name} close={url({ u: unit.id })}>
          <form action={rentOut} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="unit_id" value={unit.id} />
            <Field label={tx('Tenant')} required><input name="person" required maxLength={160} defaultValue={hold?.person} className="input" /></Field>
            <Field label={tx('Lease starts on')} required><DateField name="start_on" required defaultValue={today} /></Field><Field label={tx('Lease ends on')} required><DateField name="end_on" required defaultValue={addDays(monthsLater(today, unit.kind === 'flat' ? 12 : 36), -1)} /></Field>
            <Field label={tx('Rent a month without VAT ({c})', { c: coin })} required hint={unit.list_rent ? tx('Asking rent: {a}', { a: fmtNum(unit.list_rent, 0) }) : undefined}><input name="amount" required inputMode="decimal" defaultValue={amountInput(unit.list_rent || null)} className="input tabular-nums" /></Field>
            <Field label={tx('VAT %')}><input name="vat_pct" inputMode="decimal" defaultValue={unit.kind === 'flat' ? '0' : '20'} className="input" /></Field><Field label={tx('Pay day of the month')} hint={tx('Between 1 and 28')}><input name="pay_day" type="number" min={1} max={28} defaultValue={5} className="input" /></Field>
            <Field label={tx('Deposit ({c})', { c: coin })} hint={tx('Usually up to {n} rents', { n: fmtNum(set.deposit_months, 0) })}><input name="deposit" inputMode="decimal" className="input" /></Field><Field label={tx('Deposit as')}><select name="deposit_by" defaultValue="cash" className="input"><option value="cash">{tx('Paid in cash')}</option><option value="letter">{tx('Letter of guarantee')}</option></select></Field>
            <Field label={tx('Yearly raise')}><select name="raise_by" defaultValue="cpi" className="input"><option value="cpi">{tx('By the legal limit (inflation)')}</option><option value="fixed">{tx('A fixed percentage')}</option><option value="none">{tx('No raise')}</option></select></Field><Field label={tx('Fixed percentage')} hint={tx('Only for a fixed raise')}><input name="raise_pct" inputMode="decimal" className="input" /></Field>
            <MoreFields what={[tx('Phone'), tx('E-mail'), tx('Follow the rents from'), tx('Note')].join(', ')}>
              <Field label={tx('Phone')}><input name="phone" type="tel" maxLength={40} defaultValue={hold?.phone ?? ''} className="input" /></Field>
              <Field label={tx('E-mail')} wide><input name="email" type="email" maxLength={160} className="input" /></Field>
              <Field label={tx('Follow the rents from')} hint={tx('For a lease that began earlier: the first month we follow here')} wide><DateField name="track_from" /></Field>
              <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={1000} className="input" /></Field>
            </MoreFields>
            <button className="btn-gold sm:col-span-2">{tx('Record the lease')}</button></form>
        </SidePanel>)}

      {unit && cur && sp.do === 'edit' && can.edit && (
        <SidePanel title={tx('Change {u}', { u: unitName(unit) })} sub={cur.name} close={url({ u: unit.id })}>
          <form action={saveUnit} className="grid grid-cols-2 gap-3"><input type="hidden" name="id" value={unit.id} /><input type="hidden" name="back" value={url({ u: unit.id })} />
            <Field label={tx('Building block')}><input name="block" maxLength={20} defaultValue={unit.block} className="input" /></Field><Field label={tx('Door no.')} required><input name="code" required maxLength={20} defaultValue={unit.code} className="input" /></Field><Field label={tx('Floor')} required><input name="floor" type="number" required min={-5} max={120} defaultValue={unit.floor} className="input" /></Field><Field label={tx('Kind')}><Select name="kind" defaultValue={unit.kind} className="input">{Object.entries(UNIT_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label={tx('Offered for')}><select name="offer" defaultValue={unit.offer} className="input"><option value="sale">{tx('For sale')}</option><option value="rent">{tx('For rent')}</option><option value="none">{tx('Nobody, we use it')}</option></select></Field><Field label={tx('Gross m²')}><input name="gross_m2" inputMode="decimal" defaultValue={numberInput(unit.gross_m2 || null)} className="input" /></Field>
            <Field label={tx('List price ({c})', { c: coin })}><input name="list_price" inputMode="decimal" defaultValue={amountInput(unit.list_price || null)} className="input" /></Field><Field label={tx('Asking rent ({c})', { c: coin })}><input name="list_rent" inputMode="decimal" defaultValue={amountInput(unit.list_rent || null)} className="input" /></Field>
            <MoreFields what={[tx('Room layout'), tx('Net m²'), tx('Whose unit'), tx('Note')].join(', ')}>
              <Field label={tx('Room layout')}><input name="layout" maxLength={40} defaultValue={unit.layout ?? ''} placeholder="2+1" className="input" /></Field>
              <Field label={tx('Net m²')}><input name="net_m2" inputMode="decimal" defaultValue={numberInput(unit.net_m2 || null)} className="input" /></Field>
              <Field label={tx('Whose unit')} wide><select name="side" defaultValue={unit.side} className="input"><option value="ours">{tx('Ours')}</option><option value="landowner">{tx('The landowner’s share')}</option></select></Field>
              <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={500} defaultValue={unit.note ?? ''} className="input" /></Field>
            </MoreFields>
            <button className="btn-gold col-span-2">{tx('Save')}</button></form>
          {['for_sale', 'for_rent', 'own', 'landowner'].includes(s ?? '') && <form action={removeUnit} className="mt-4 border-t border-border pt-4"><input type="hidden" name="id" value={unit.id} /><input type="hidden" name="back" value={url({ u: undefined })} /><ConfirmButton className="btn-danger" title={tx('Delete this unit?')} message={tx('Only a unit that was never sold or rented can be deleted.')} confirmLabel={tx('Delete')}>{tx('Delete the unit')}</ConfirmButton></form>}
        </SidePanel>)}
    </div>);
}
