import Link from 'next/link';
import { ArrowDownToLine, Percent, Tag, TrendingUp } from 'lucide-react';
import DateField from '@/components/DateField';
import { Empty, Field, Pill, Section, Stat, StatGrid, StatusTabs, type Tone } from '@/components/ui';
import { loadPeople } from '@/lib/claims-server';
import { todayIst } from '@/lib/day';
import { monthLabel } from '@/lib/finance';
import { lowestOf, type Floor, type FloorAnswer, type FloorFacts, type FloorState } from '@/lib/floor';
import { loadFloors } from '@/lib/floor-server';
import { amountInput, fmtDay, fmtNum, pctText } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { unitName } from '@/lib/property';
import { loadBoard, loadBuildings, loadProjects, loadUnits } from '@/lib/property-server';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { L, tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { short } from '../parts';
import { saveFloor } from './actions';
import OneFlat from './OneFlat';

const TONE: Record<FloorState, Tone> = { paid: 'ok', free: 'ok', ok: 'ok', tight: 'warn', below: 'danger' };
const STATE = L({ paid: 'Cost and profit are covered', free: 'The cost is covered', ok: 'There is room', tight: 'Hardly any room', below: 'List prices are too low' }) as Record<FloorState, string>;
const pc = (v: number) => pctText(fmtNum(v * 100, 1));

/** How low the price of what is left may go: expected cost and wanted profit, less what is sold already. */
export default async function Remaining(props: { searchParams: Promise<{ b?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), rights = await loadRights(supabase, 'property');
  const head = <PageTitle title={tx('Lowest price')} sub={tx('How far the price of what is left can go down without losing the cost or the profit')} />;
  if (!rights.has('property.floor.view')) return <div>{head}<div className="p-4 sm:p-6"><div className="card"><Empty title={tx('Cost and profit are not shown to you')} text={tx('That needs the right “Lowest price: see it with the cost behind it”.')} /></div></div></div>;
  const [rows, buildings, projects, people] = await Promise.all([loadFloors(supabase, today), loadBuildings(supabase), loadProjects(supabase), loadPeople(supabase)]);
  const open = rows.filter((r) => buildings.of(r.x.building_id)).sort((a, b) => b.x.left_n - a.x.left_n), cur = open.find((r) => r.x.building_id === sp.b) ?? open[0] ?? null;
  if (!cur) return <div>{head}<div className="p-4 sm:p-6"><div className="card"><Empty title={tx('Nothing is for sale')} text={tx('Units marked “for sale” in a building appear here.')} /></div></div></div>;
  const b = buildings.of(cur.x.building_id)!, [units, board] = await Promise.all([loadUnits(supabase, b.id), loadBoard(supabase, b.id)]), state = new Map(board.map((r) => [r.unit_id, r]));
  const left = units.filter((u) => ['for_sale', 'held'].includes(state.get(u.id)?.state ?? '') && u.side !== 'landowner').sort((x, y) => x.block.localeCompare(y.block) || x.floor - y.floor || x.code.localeCompare(y.code, 'tr', { numeric: true }));
  const { x, f, a } = cur, can = rights.has('property.setup.change'), m2 = (v: number, m: number) => (m > 0 ? tx('{a} per m²', { a: fmtNum(v / m, 0) }) : undefined);
  return (
    <div>{head}
      <div className="space-y-4 p-4 sm:p-6">
        {open.length > 1 && <StatusTabs cur={b.id} href={(k) => `/app/property/remaining?b=${k}`} tabs={open.map((r) => ({ k: r.x.building_id, l: buildings.of(r.x.building_id)!.name, n: r.x.left_n || null, tone: r.a ? TONE[r.a.state] : 'muted' as const }))} />}
        {a && f && <StatGrid>
          <Stat label={tx('What is left must bring')} value={a.goal > 0 ? short(a.goal, x.currency) : tx('nothing more')} icon={ArrowDownToLine} tone={TONE[a.state]} sub={a.goal > 0 ? m2(a.goal, x.left_m2) : tx('cost and profit are already in')} />
          <Stat label={tx('At list prices it brings')} value={short(x.left_list, x.currency)} icon={Tag} sub={x.left_n === 1 ? tx('one unit') : tx('{n} units · {p}', { n: x.left_n, p: m2(x.left_list, x.left_m2) ?? '' })} />
          <Stat label={tx('Room under the list price')} value={a.goal <= 0 ? '—' : pc(a.room)} icon={Percent} tone={TONE[a.state]} sub={STATE[a.state]} />
          <Stat label={tx('Profit at list prices')} value={short(a.atList, x.currency)} icon={TrendingUp} tone={a.atList < 0 ? 'danger' : undefined} sub={a.atListPct !== null ? tx('{p} of the cost, {q} is wanted', { p: pctText(Math.round(a.atListPct)), q: pctText(fmtNum(f.margin_pct, 2)) }) : undefined} />
        </StatGrid>}

        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="space-y-4">
            {!a || !f ? <div className="card"><Empty title={f ? tx('The forecast of the project is missing') : tx('The cost of this building is not entered yet')} text={f ? tx('The share is entered, but the project has no monthly cost record. Write the cost as an amount, or save the month in the cost module.') : can ? tx('Enter it once on the right. After that the lowest price follows the monthly cost forecast by itself.') : tx('Whoever sets up the property module enters it.')} /></div> : <>
              <Steps x={x} f={f} a={a} project={projects.of(b.project_id)?.name ?? ''} />
              <Section title={tx('What is left')} n={left.length} pad={false} sub={x.no_price ? tx('{n} units have no list price and are not counted', { n: x.no_price }) : tx('Every list price goes down by the same part')}>
                {!left.length ? <Empty compact title={tx('Everything is sold')} /> : <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Unit for sale')}</th><th className="hidden text-end sm:table-cell">{tx('Net m²')}</th><th className="text-end">{tx('List price')}</th><th className="text-end">{tx('Lowest price')}</th><th className="hidden text-end sm:table-cell">{tx('Without profit')}</th></tr></thead>
                  <tbody>{left.map((u) => <tr key={u.id}><td><Link href={`/app/property?b=${b.id}&u=${u.id}`} className="font-medium hover:text-gold">{unitName(u)}</Link>{state.get(u.id)?.state === 'held' && <Pill tone="gold">{tx('Held')}</Pill>}<span className="block text-[12px] text-muted">{u.layout}</span></td><td className="hidden text-end tabular-nums sm:table-cell">{u.net_m2 ? fmtNum(u.net_m2, 0) : '—'}</td>
                    <td className="whitespace-nowrap text-end tabular-nums">{u.list_price ? fmtNum(u.list_price, 0) : '—'}</td><td className={`whitespace-nowrap text-end font-medium tabular-nums ${a.state === 'below' ? 'text-danger' : ''}`}>{u.list_price ? (a.goal > 0 ? fmtNum(lowestOf(u.list_price, a.goalRate)!, 0) : tx('any price')) : '—'}</td><td className="hidden whitespace-nowrap text-end tabular-nums text-muted sm:table-cell">{u.list_price ? (a.bare > 0 ? fmtNum(lowestOf(u.list_price, a.bareRate)!, 0) : tx('any price')) : '—'}</td></tr>)}</tbody></table></div>}</Section></>}
          </div>
          <div className="space-y-4">
            {a && a.goal > 0 && left.some((u) => u.list_price) && <Section title={tx('If one goes for less')} sub={tx('What the others have to bring then')}><OneFlat key={b.id} units={left.filter((u) => u.list_price).map((u) => ({ id: u.id, name: unitName(u), list: u.list_price! }))} goal={a.goal} goalRate={a.goalRate} bareRate={a.bareRate} left={x.left_list} currency={x.currency} /></Section>}
            {can ? <Section title={tx('What it is built on')} sub={f ? tx('last changed by {n} on {d}', { n: people.name(f.updated_by), d: fmtDay(f.updated_at) }) : undefined}><FloorForm key={b.id} b={b.id} f={f} x={x} project={projects.of(b.project_id)?.name ?? null} /></Section> : f?.note ? <Section title={tx('Note')}><p className="text-[13px]">{f.note}</p></Section> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The sum from the cost to the lowest price, line by line. */
function Steps({ x, f, a, project }: { x: FloorFacts; f: Floor; a: FloorAnswer; project: string }) {
  const c = x.currency, lines: [string, string | null, number, 'sum' | 'end' | ''][] = [
    [tx('Cost of the building'), f.share_pct !== null ? tx('{p} of the expected cost of {n}, {m}', { p: pctText(fmtNum(f.share_pct, 2)), n: project, m: monthLabel(a.month!) }) : tx('entered as an amount'), a.building, ''],
    ...(f.land ? [[tx('Land'), null, f.land, '']] as [string, null, number, ''][] : []), ...(f.other ? [[tx('Permits, finance and other'), null, f.other, '']] as [string, null, number, ''][] : []),
    ...(a.waiting ? [[tx('Until the last sale'), tx('{n} months, {a} each', { n: a.months, a: fmtNum(f.month_cost, 0) }), a.waiting, '']] as [string, string, number, ''][] : []),
    ...(a.profit ? [[tx('Profit wanted'), pctText(fmtNum(f.margin_pct, 2)), a.profit, '']] as [string, string, number, ''][] : []),
    [tx('Must come in'), f.sell_pct ? tx('with the {p} that selling costs', { p: pctText(fmtNum(f.sell_pct, 2)) }) : null, a.must, 'sum'], [tx('Sold so far'), tx('{n} units', { n: x.sold }), -x.sold_amount, ''], [tx('What is left must bring'), tx('{n} units', { n: x.left_n }), a.goal, 'end']];
  return (
    <Section title={tx('How the lowest price comes about')} action={<Pill tone={TONE[a.state]}>{STATE[a.state]}</Pill>} pad={false}>
      <dl className="divide-y divide-border/60 text-[13px]">{lines.map(([l, s, v, k]) => <div key={l} className={`flex items-baseline justify-between gap-4 px-4 py-2 ${k ? 'bg-surface-2/50 font-semibold' : ''}`}><dt className="min-w-0">{l}{s && <span className="block text-[12px] font-normal text-muted">{s}</span>}</dt><dd className={`whitespace-nowrap tabular-nums ${k === 'end' ? 'text-[15px]' : ''}`}>{v < 0 ? '−' : ''}{fmtNum(Math.abs(v), 0)} {c}</dd></div>)}</dl>
      <div className="space-y-1.5 border-t border-border/60 px-4 py-3 text-[13px] text-muted">
        {a.moved && Math.abs(a.moved.goal) > 0.5 && x.left_n > 0 && <p>{a.moved.goal > 0 ? tx('Since the forecast of {m} the building became {a} dearer: every m² that is left has to bring {b} more.', { m: monthLabel(a.moved.from), a: `${fmtNum(a.moved.cost, 0)} ${c}`, b: fmtNum(a.moved.goal / Math.max(1, x.left_m2), 0) }) : tx('Since the forecast of {m} the building became {a} cheaper: every m² that is left may bring {b} less.', { m: monthLabel(a.moved.from), a: `${fmtNum(-a.moved.cost, 0)} ${c}`, b: fmtNum(-a.moved.goal / Math.max(1, x.left_m2), 0) })}</p>}
        {x.new_n > 0 && x.new_m2 > 0 && a.goal > 0 && x.left_m2 > 0 && <p>{tx('The sales of the last six months brought {a} per m²; what is left has to bring {b}.', { a: fmtNum(x.new_amount / x.new_m2, 0), b: fmtNum(a.goal / x.left_m2, 0) })}</p>}
        {x.sold > 0 && x.sold_list > x.sold_amount && <p>{tx('So far the prices went {p} below the list.', { p: pc(1 - x.sold_amount / x.sold_list) })}</p>}
      </div>
    </Section>
  );
}

function FloorForm({ b, f, x, project }: { b: string; f: Floor | null; x: FloorFacts; project: string | null }) {
  const own = !project || (!!f && f.share_pct === null);
  return (
    <form action={saveFloor} className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2"><input type="hidden" name="building_id" value={b} />
      {project ? <fieldset className="space-y-2 text-[13px] sm:col-span-2"><legend className="mb-1 text-[12px] text-muted">{tx('Cost of the building')}</legend>
        <label className="flex flex-wrap items-center gap-2"><input type="radio" name="how" value="share" defaultChecked={!own} /><span className="min-w-0 flex-1">{tx('A share of the expected cost of {n}', { n: project })}</span><span className="flex items-center gap-1.5"><input name="share_pct" inputMode="decimal" defaultValue={numberInput(f?.share_pct)} aria-label={tx('The share')} className="input !w-24 text-end" />%</span></label>
        <label className="flex flex-wrap items-center gap-2"><input type="radio" name="how" value="amount" defaultChecked={own} /><span className="min-w-0 flex-1">{tx('An amount')}</span><span className="flex items-center gap-1.5"><input name="cost" inputMode="decimal" defaultValue={amountInput(f?.cost)} aria-label={tx('An amount')} className="input !w-40 text-end" />{x.currency}</span></label></fieldset>
        : <><input type="hidden" name="how" value="amount" /><Field label={`${tx('Cost of the building')} (${x.currency})`} required wide><input name="cost" required inputMode="decimal" defaultValue={amountInput(f?.cost)} className="input" /></Field></>}
      <Field label={`${tx('Land')} (${x.currency})`}><input name="land" inputMode="decimal" defaultValue={amountInput(f?.land || null)} className="input" /></Field>
      <Field label={tx('Permits, finance and other')}><input name="other" inputMode="decimal" defaultValue={amountInput(f?.other || null)} className="input" /></Field>
      <Field label={tx('Profit wanted (% of the cost)')}><input name="margin_pct" inputMode="decimal" defaultValue={numberInput(f?.margin_pct ?? '')} className="input" /></Field>
      <Field label={tx('Costs of selling (% of the price)')} hint={tx('Agency, title deed, advertising')}><input name="sell_pct" inputMode="decimal" defaultValue={numberInput(f?.sell_pct ?? '')} className="input" /></Field>
      <Field label={tx('Cost of every month until it is sold')} hint={tx('Interest, guards, upkeep')}><input name="month_cost" inputMode="decimal" defaultValue={amountInput(f?.month_cost || null)} className="input" /></Field>
      <Field label={tx('Last sale expected on')}><DateField name="last_sale" defaultValue={f?.last_sale ?? ''} className="input" /></Field>
      <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={600} defaultValue={f?.note ?? ''} className="input" /></Field>
      <button className="btn-gold sm:col-span-2">{tx('Save')}</button>
    </form>
  );
}
