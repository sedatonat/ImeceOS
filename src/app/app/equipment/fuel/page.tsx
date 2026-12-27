import Link from 'next/link';
import { CircleOff, Fuel, Gauge, TrendingUp } from 'lucide-react';
import DateField from '@/components/DateField';
import { Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { addDays } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { blur, dipGap, machineState, machineText, MACHINE_STATE, MACHINE_TONE, overNorm, perHour, tankState, tankText, TANK_STATE, TANK_TONE, TOLERANCE, unknownFuel, type Machine, type MachineState, type Tank, type TankState } from '@/lib/fuel';
import { loadDips, loadFuelClasses, loadFuelDays, loadFuelPrice, loadMachines, loadTanks } from '@/lib/fuel-server';
import { numberInput } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { ProjectPick } from '../../contracts/parts';
import { saveDip, saveMachine, saveNorms } from './actions';

type SP = { all?: string; p?: string; v?: string; id?: string; tank?: string };
const DAYS = 30, RANK: Record<MachineState, number> = { idle: 0, over: 1, full: 2, blank: 3, ok: 4, norm: 5 }, TRANK: Record<TankState, number> = { missing: 0, never: 1, due: 2, more: 3, ok: 4 };
const lt = (n: number | null) => (n === null ? '—' : `${fmtNum(n, 0)} l`), lh = (n: number | null) => (n === null ? '—' : fmtNum(n, 1));

/** Fuel: which machine burns more than its hours explain, and whether the tank holds what the book says. */
export default async function FuelPage(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), from = addDays(today, 1 - DAYS);
  const [machines, tanks, projects, classes, price, eq, wh] = await Promise.all([loadMachines(supabase, from, today), loadTanks(supabase, DAYS), loadProjects(supabase), loadFuelClasses(supabase), loadFuelPrice(supabase), loadRights(supabase, 'equipment'), loadRights(supabase, 'warehouse')]);
  const project = projects.of(sp.p), here = <T extends { project_id: string | null }>(l: T[]) => l.filter((x) => !project || x.project_id === project.id), site = (id: string | null) => projects.of(id)?.name ?? '—';
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ p: sp.p, v: sp.v, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/equipment/fuel${q ? `?${q}` : ''}`; };
  const list = here(machines).map((m) => ({ m, s: machineState(m) })).sort((a, b) => RANK[a.s] - RANK[b.s] || overNorm(b.m) - overNorm(a.m) || b.m.litres - a.m.litres || a.m.code.localeCompare(b.m.code)), store = here(tanks).map((t) => ({ t, s: tankState(t, today) })).sort((a, b) => TRANK[a.s] - TRANK[b.s] || a.t.name.localeCompare(b.t.name, 'tr'));
  const view = ['tanks', 'norms'].includes(sp.v ?? '') ? sp.v! : sp.tank ? 'tanks' : 'machines', sel = list.find((x) => x.m.asset_id === sp.id) ?? null, tank = store.find((x) => x.t.id === sp.tank) ?? null, canMachine = eq.has('equipment.eq_assets.change'), canDip = wh.has('warehouse.liquid_tanks.change');
  const over = list.filter((x) => overNorm(x.m) > 0), idle = list.filter((x) => x.m.idle_litres > 0), lost = store.filter((x) => x.s === 'missing'), dips = store.filter((x) => x.s === 'never' || x.s === 'due'), burned = list.reduce((a, x) => a + x.m.litres, 0), hours = list.reduce((a, x) => a + x.m.work_hours, 0), extra = over.reduce((a, x) => a + overNorm(x.m), 0), gone = lost.reduce((a, x) => a - (dipGap(x.t) ?? 0), 0);
  const used = new Set(machines.map((m) => m.class_code)), open = classes.filter((c) => c.norm === null && used.has(c.code)), cost = (n: number) => (price && n > 0 ? ` · ${tx('about {a}', { a: `${fmtNum(n * price.amount, 0)} ${price.cur}` })}` : '');
  return (
    <div>
      <PageTitle title={tx('Fuel check')} sub={tx('Litres against working hours, and the tank against its book. Fuel leaves in small amounts; it shows here, not on the invoice.')}><ProjectPick list={projects.live} cur={project?.id} /></PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Burned above the norm')} value={lt(extra)} icon={TrendingUp} tone={over.length ? 'danger' : 'ok'} href={url({ v: '', id: '', tank: '' })} sub={over.length ? `${tx('{n} machines', { n: over.length })}${cost(extra)}` : tx('no machine is more than {p}% above', { p: TOLERANCE })} />
          <Stat label={tx('Fuel without work')} value={lt(idle.reduce((a, x) => a + x.m.idle_litres, 0))} icon={CircleOff} tone={idle.length ? 'danger' : 'ok'} href={url({ v: '', id: '', tank: '' })} sub={idle.length ? tx('{n} machines were filled on days without work', { n: idle.length }) : tx('every filled machine also worked')} />
          <Stat label={tx('Missing from the tanks')} value={lt(gone)} icon={Gauge} tone={lost.length ? 'danger' : dips.length ? 'warn' : 'ok'} href={url({ v: 'tanks', id: '', tank: '' })} sub={lost.length ? `${tx('{n} tanks', { n: lost.length })}${cost(gone)}` : dips.length ? tx('{n} tanks have to be measured', { n: dips.length }) : tx('book and tank agree')} />
          <Stat label={tx('Filled in {n} days', { n: DAYS })} value={lt(burned)} icon={Fuel} sub={`${hours ? tx('{n} litres per working hour', { n: fmtNum(burned / hours, 1) }) : ''}${cost(burned)}`} />
        </StatGrid>
        <div className="card">
          <div className="px-2"><StatusTabs cur={view} href={(k) => url({ v: k === 'machines' ? '' : k, id: '', tank: '' })} tabs={[{ k: 'machines', l: tx('Machines'), n: list.filter((x) => RANK[x.s] < 4).length, tone: 'danger' }, { k: 'tanks', l: tx('Tanks'), n: lost.length + dips.length, tone: 'warn' }, { k: 'norms', l: tx('Norms'), n: open.length, tone: 'gold' }]} /></div>
          {view === 'machines' ? (!list.length ? <Empty title={tx('No machine worked in these {n} days', { n: DAYS })} /> : <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Machine')}</th><th className="hidden text-end md:table-cell">{tx('Litres')}</th><th className="hidden text-end md:table-cell">{tx('Hours')}</th><th className="text-end">{tx('Litres per hour')}</th><th className="hidden text-end sm:table-cell">{tx('Norm')}</th><th className="hidden sm:table-cell">{tx('State')}</th></tr></thead>
            <tbody>{firstRows(list, sp).map(({ m, s }) => <tr key={m.asset_id} className={sel?.m.asset_id === m.asset_id ? 'bg-gold/10' : ''}><td><Link href={url({ id: m.asset_id })} scroll={false} className="font-medium hover:underline">{m.name}</Link><div className="text-[12px] text-muted">{m.code} · {project ? m.class : site(m.project_id)}</div><div className="mt-1 space-y-1 sm:hidden"><Pill tone={MACHINE_TONE[s]}>{MACHINE_STATE[s]}</Pill><p className="text-[12px] text-muted">{machineText(m)}</p></div></td>
              <td className="hidden whitespace-nowrap text-end tabular-nums md:table-cell">{fmtNum(m.litres, 0)}</td><td className="hidden whitespace-nowrap text-end tabular-nums md:table-cell">{fmtNum(m.work_hours, 0)}</td><td className={`whitespace-nowrap text-end tabular-nums ${s === 'over' ? 'font-semibold text-danger' : ''}`}>{lh(perHour(m))}</td><td className="hidden whitespace-nowrap text-end tabular-nums sm:table-cell">{lh(m.norm)}</td>
              <td className="hidden sm:table-cell"><Pill tone={MACHINE_TONE[s]}>{MACHINE_STATE[s]}</Pill><div className="mt-0.5 text-[12px] text-muted">{machineText(m)}</div></td></tr>)}</tbody></table><MoreRows of={list.length} /></div>)
          : view === 'tanks' ? (!store.length ? <Empty title={tx('No tanks yet')} action={<Link href="/app/warehouse/tanks" className="btn-ghost">{tx('Liquid tanks')}</Link>} /> : <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Tank')}</th><th className="text-end">{tx('By the book')}</th><th className="hidden text-end md:table-cell">{tx('Last measured')}</th><th className="hidden text-end md:table-cell">{tx('Out in {n} days', { n: DAYS })}</th><th className="hidden text-end lg:table-cell">{tx('Written on machines')}</th><th className="hidden sm:table-cell">{tx('State')}</th></tr></thead>
            <tbody>{store.map(({ t, s }) => <tr key={t.id} className={tank?.t.id === t.id ? 'bg-gold/10' : ''}><td><Link href={url({ v: 'tanks', tank: t.id })} scroll={false} className="font-medium hover:underline">{t.name}</Link><div className="text-[12px] text-muted">{site(t.project_id)} · {tx('holds {q}', { q: lt(t.capacity) })}</div><div className="mt-1 space-y-1 sm:hidden"><Pill tone={TANK_TONE[s]}>{TANK_STATE[s]}</Pill><p className="text-[12px] text-muted">{tankText(t, today)}</p></div></td>
              <td className="whitespace-nowrap text-end tabular-nums">{lt(t.level)}</td><td className="hidden whitespace-nowrap text-end tabular-nums md:table-cell">{lt(t.dip)}{t.dip_on && <span className="block text-[12px] text-muted">{fmtDay(t.dip_on)}</span>}</td><td className="hidden whitespace-nowrap text-end tabular-nums md:table-cell">{lt(t.went)}{unknownFuel(t) > 0 && <span className="block text-[12px] text-danger">{tx('{q} on no machine', { q: lt(unknownFuel(t)) })}</span>}</td><td className="hidden whitespace-nowrap text-end tabular-nums lg:table-cell">{lt(t.machines)}</td>
              <td className="hidden sm:table-cell"><Pill tone={TANK_TONE[s]}>{TANK_STATE[s]}</Pill><div className="mt-0.5 text-[12px] text-muted">{tankText(t, today)}</div></td></tr>)}</tbody></table></div>)
          : <form action={saveNorms} className="p-4"><p className="mb-3 text-[13px] text-muted">{tx('Litres in one working hour. Write 0 for what burns none, and leave the box empty when nobody knows. A machine that differs gets its own figure in its panel.')}</p>
            <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">{classes.map((c) => { const mine = machines.filter((m) => m.class_code === c.code && perHour(m) !== null), l = mine.reduce((a, m) => a + m.litres, 0), h = mine.reduce((a, m) => a + m.work_hours, 0); return <label key={c.code} className="grid grid-cols-[minmax(0,1fr)_84px] items-center gap-3 border-b border-border/60 py-1.5 text-[13px]"><span className="min-w-0"><span className="block truncate">{c.name}</span><span className="block text-[12px] text-muted">{h ? tx('{n} machines, {q} litres per hour now', { n: mine.length, q: fmtNum(l / h, 1) }) : tx('none at work')}</span></span><input type="hidden" name="code" value={c.code} />{canMachine ? <input name={`lh:${c.code}`} inputMode="decimal" defaultValue={numberInput(c.norm)} className="input text-end" /> : <span className="text-end tabular-nums">{lh(c.norm)}</span>}</label>; })}</div>
            {canMachine && <button className="btn-gold mt-4">{tx('Save the norms')}</button>}</form>}
        </div>
      </div>
      {tank ? <TankPanel t={tank.t} s={tank.s} /> : sel ? <MachinePanel m={sel.m} s={sel.s} /> : null}
    </div>
  );

  async function MachinePanel({ m, s }: { m: Machine; s: MachineState }) {
    const days = await loadFuelDays(supabase, m.asset_id, from), more = overNorm(m), rate = perHour(m);
    return (
      <SidePanel title={m.name} sub={`${m.code} · ${site(m.project_id)}`} close={url({ id: '' })} actions={<Link href={`/app/equipment/assets/${m.code}`} className="btn-ghost">{tx('Machine file')}</Link>}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2"><Pill tone={MACHINE_TONE[s]}>{MACHINE_STATE[s]}</Pill><span className="text-[13px] text-muted">{machineText(m)}</span></div>
          <Props rows={[[tx('In {n} days', { n: DAYS }), `${lt(m.litres)} · ${tx('{n} hours', { n: fmtNum(m.work_hours, 0) })}`], [tx('Litres per hour'), lh(rate)], [tx('Norm'), m.norm === null ? tx('not set') : `${lh(m.norm)}${m.own_norm ? ` · ${tx('its own')}` : ` · ${tx('of its class')}`}`], ...(more ? [[tx('Above the norm'), `${lt(more)}${cost(more)}`] as [string, string]] : []), ...(m.idle_days ? [[tx('Filled without work'), `${lt(m.idle_litres)} · ${tx('{n} days', { n: m.idle_days })}`] as [string, string]] : []), [tx('Biggest filling'), lt(m.biggest)]]} />
          {canMachine && <Section title={tx('This machine')}><form key={m.asset_id} action={saveMachine} className="space-y-3"><input type="hidden" name="id" value={m.asset_id} /><div className="grid grid-cols-2 items-start gap-3"><Field label={tx('Litres per hour')} hint={tx('empty: as its class')}><input name="norm" inputMode="decimal" defaultValue={m.own_norm ? numberInput(m.norm) : ''} className="input text-end" /></Field><Field label={tx('Its tank holds (litres)')}><input name="tank_lt" inputMode="decimal" defaultValue={numberInput(m.tank_lt)} className="input text-end" /></Field></div><button className="btn-ghost">{tx('Save')}</button></form></Section>}
          <Section title={tx('Day by day')} pad={false}><div className="max-h-96 overflow-auto"><table className="tbl w-full"><thead><tr><th>{tx('Day')}</th><th className="text-end">{tx('Hours')}</th><th className="text-end">{tx('Litres')}</th></tr></thead><tbody>{days.map((d) => <tr key={d.id}><td className="whitespace-nowrap">{fmtDay(d.work_date)}{d.operator_name && <span className="block text-[12px] text-muted">{d.operator_name}</span>}</td><td className="whitespace-nowrap text-end tabular-nums">{fmtNum(d.work_hours, 1)}</td><td className={`whitespace-nowrap text-end tabular-nums ${d.fuel_lt > 0 && !d.work_hours ? 'font-semibold text-danger' : m.tank_lt && d.fuel_lt > m.tank_lt ? 'text-warn' : ''}`}>{d.fuel_lt ? fmtNum(d.fuel_lt, 0) : '—'}</td></tr>)}</tbody></table></div></Section>
          <Link href={`/app/equipment/usage?asset=${m.asset_id}`} className="text-[13px] text-gold hover:underline">{tx('Correct the daily slips')}</Link>
        </div>
      </SidePanel>
    );
  }
  async function TankPanel({ t, s }: { t: Tank; s: TankState }) {
    const [history, people] = await Promise.all([loadDips(supabase, t.id), loadPeople(supabase)]), gap = dipGap(t), unknown = unknownFuel(t);
    return (
      <SidePanel title={t.name} sub={site(t.project_id)} close={url({ v: 'tanks', tank: '' })} actions={<Link href="/app/warehouse/tanks" className="btn-ghost">{tx('Liquid tanks')}</Link>}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2"><Pill tone={TANK_TONE[s]}>{TANK_STATE[s]}</Pill><span className="text-[13px] text-muted">{tankText(t, today)}</span></div>
          <Props rows={[[tx('By the book now'), `${lt(t.level)} / ${lt(t.capacity)}`], ...(gap !== null ? [[tx('Last measured'), `${lt(t.dip)} · ${fmtDay(t.dip_on)}`], [tx('The book said'), `${lt(t.dip_book)} (${gap > 0 ? '+' : ''}${fmtNum(gap, 0)} l)`]] as [string, string][] : []), [tx('In and out in {n} days', { n: DAYS }), `${lt(t.came)} / ${lt(t.went)}`], [tx('Written on machines'), lt(t.machines)]]} />
          <p className="text-[13px] text-muted">{unknown ? tx('{q} left this tank and stands on no machine. Look at the slips of the store and at the daily slips of the machines.', { q: lt(unknown) }) : t.machines > t.went ? tx('The machines of this site also got fuel that did not come from this tank: a station or a tanker.') : tx('What left the tank stands on the machines.')}</p>
          {canDip && <Section title={tx('Measure the tank')} sub={tx('A difference up to {q} is the stick, not a loss.', { q: lt(blur(t)) })}><form key={t.dip_id ?? 'first'} action={saveDip} className="space-y-3"><input type="hidden" name="tank" value={t.id} /><div className="grid grid-cols-2 items-start gap-3"><Field label={tx('Day')} required><DateField name="on" required max={today} defaultValue={today} /></Field><Field label={tx('Litres in the tank')} required><input name="litres" required inputMode="decimal" className="input text-end" /></Field></div><Field label={tx('Note')}><input name="note" maxLength={300} className="input" /></Field><button className="btn-gold">{tx('Save the reading')}</button></form></Section>}
          <Section title={tx('Earlier readings')} pad={false}>{!history.length ? <Empty compact title={tx('Not measured yet')} /> : <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Day')}</th><th className="text-end">{tx('In the tank')}</th><th className="text-end">{tx('Difference')}</th></tr></thead><tbody>{history.map((d) => { const g = Math.round(d.litres - d.book); return <tr key={d.id}><td>{fmtDay(d.on_day)}<span className="block text-[12px] text-muted">{people.name(d.created_by)}{d.note ? ` · ${d.note}` : ''}</span></td><td className="whitespace-nowrap text-end tabular-nums">{lt(d.litres)}</td><td className={`whitespace-nowrap text-end tabular-nums ${g < -blur(t) ? 'font-semibold text-danger' : ''}`}>{g > 0 ? '+' : ''}{fmtNum(g, 0)} l</td></tr>; })}</tbody></table></div>}</Section>
        </div>
      </SidePanel>
    );
  }
}
