import Link from 'next/link';
import { CalendarClock, PackageCheck, Route, Truck } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import Files from '@/components/Files';
import { Empty, Field, Pill, Props, Select, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { addDays, dayDiff } from '@/lib/claims';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { fixText, type Load, type Piece } from '@/lib/fabrication';
import { loadLoads, PIECE, toPiece } from '@/lib/fabrication-server';
import { fetchAll } from '@/lib/fetch-all';
import { fmtDateTime, fmtDay, fmtNum } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import SelectAll from '../../dcc/SelectAll';
import { ProjectPick } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { arriveLoad, backLoad, saveLoad, sendLoad, takeOff } from '../actions';
import { kilos, NoSight } from '../parts';

type SP = { all?: string; p?: string; v?: string; id?: string; edit?: string; new?: string };
type State = 'yard' | 'road' | 'here';
const stateOf = (b: Load): State => (b.arrived_on ? 'here' : b.sent_on ? 'road' : 'yard');

/** What stands on which truck: loaded in the yard, on the road, arrived. A piece that was not on the truck shows on the day it is missed, not on the day the crane needs it. */
export default async function Loads(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), rights = await loadRights(supabase, 'fabrication');
  if (!rights.has('fabrication.records.view')) return <div><PageTitle title={tx('Truckloads')} /><div className="p-4 sm:p-6"><NoSight /></div></div>;
  const today = todayIst(), can = rights.has('fabrication.loads.change'), [loads, projects, on] = await Promise.all([loadLoads(supabase), loadProjects(supabase), fetchAll<{ id: string; load_id: string; weight_kg: number | null; fix: string | null }>(() => supabase.from('fb_pieces').select('id, load_id, weight_kg, fix').not('load_id', 'is', null))]);
  const sum = new Map<string, { n: number; kg: number; fix: number }>(); for (const p of on.data) { const s = sum.get(p.load_id) ?? { n: 0, kg: 0, fix: 0 }; sum.set(p.load_id, { n: s.n + 1, kg: s.kg + Number(p.weight_kg ?? 0), fix: s.fix + (p.fix ? 1 : 0) }); }
  const here = loads.filter((b) => !sp.p || b.project_id === sp.p), of = (s: State) => here.filter((b) => stateOf(b) === s), yard = of('yard'), road = of('road'), done = of('here'), sel = loads.find((b) => b.id === sp.id), view: State = sel && !sp.v ? stateOf(sel) : (['yard', 'road', 'here'].includes(sp.v ?? '') ? sp.v as State : yard.length ? 'yard' : road.length ? 'road' : 'here');
  const list = (view === 'yard' ? yard : view === 'road' ? road : done).sort((a, b) => (view === 'yard' ? (a.planned_on ?? '9').localeCompare(b.planned_on ?? '9') : (b.arrived_on ?? b.sent_on ?? '').localeCompare(a.arrived_on ?? a.sent_on ?? '')) || b.number.localeCompare(a.number)), used = [...new Set(loads.map((b) => b.project_id))], long = road.filter((b) => dayDiff(b.sent_on!, today) > 3), week = done.filter((b) => b.arrived_on! > addDays(today, -7));
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ p: sp.p, v: sp.v, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/fabrication/loads${q ? `?${q}` : ''}`; }, tot = (xs: Load[]) => xs.reduce((a, b) => { const s = sum.get(b.id); return { n: a.n + (s?.n ?? 0), kg: a.kg + (s?.kg ?? 0) }; }, { n: 0, kg: 0 });
  const [{ data: rows }, { data: gate }] = sel ? await Promise.all([supabase.from('v_fb_pieces').select(PIECE).eq('load_id', sel.id).order('zone_name').order('seq').order('mark').order('id').limit(1000), can && !sel.arrived_on ? supabase.from('truck_orders').select('id, number, plate, requested_at').eq('project_id', sel.project_id).is('unloaded_at', null).order('requested_at', { ascending: false }).order('id').limit(50) : supabase.from('truck_orders').select('id, number, plate, requested_at').eq('id', sel.truck_id ?? '00000000-0000-0000-0000-000000000000')]) : [{ data: null }, { data: null }];
  const pieces = ((rows ?? []) as any[]).map(toPiece), mine = tot(sel ? [sel] : []), T = tot(road), Y = tot(yard);
  return (
    <div>
      <PageTitle title={tx('Truckloads')} sub={tx('What stands on which truck, and what was missing when it came')}>
        {used.length > 1 && <ProjectPick list={projects.list.filter((p) => used.includes(p.id))} cur={sp.p} keep={{ v: sp.v }} />}
        <Link href={`/app/fabrication/pieces?${new URLSearchParams({ ...(sp.p ? { p: sp.p } : {}), at: 'ready' })}`} className="btn-gold">{tx('Load a truck')}</Link>
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!loads.length ? <div className="card"><Empty icon={Truck} title={tx('No truckload yet')} text={tx('Pieces that passed the inspection and are painted stand under “Ready to ship”. Tick them there and put them on a truck.')} action={<Link href="/app/fabrication/pieces?at=ready" className="btn-ghost">{tx('Ready to ship')}</Link>} /></div> : <>
          <StatGrid cols={3}>
            <Stat label={tx('Being loaded')} value={yard.length} icon={PackageCheck} href={url({ v: 'yard' })} sub={tx('{n} pieces, {w}', { n: Y.n, w: kilos(Y.kg) })} />
            <Stat label={tx('On the road')} value={road.length} icon={Route} tone={long.length ? 'warn' : undefined} href={url({ v: 'road' })} sub={long.length ? tx('{n} for more than three days', { n: long.length }) : tx('{n} pieces, {w}', { n: T.n, w: kilos(T.kg) })} />
            <Stat label={tx('Arrived in seven days')} value={week.length} icon={CalendarClock} href={url({ v: 'here' })} sub={tx('{n} pieces, {w}', { n: tot(week).n, w: kilos(tot(week).kg) })} />
          </StatGrid>
          <section className="card overflow-hidden">
            <StatusTabs cur={view} href={(k) => url({ v: k })} tabs={[{ k: 'yard', l: tx('Being loaded'), n: yard.length }, { k: 'road', l: tx('On the road'), n: road.length, tone: long.length ? 'warn' : undefined }, { k: 'here', l: tx('Arrived'), n: done.length }]} />
            {!list.length ? <Empty compact title={view === 'yard' ? tx('No truck is being loaded') : view === 'road' ? tx('Nothing is on the road') : tx('Nothing has arrived yet')} /> : <div className="overflow-x-auto"><table className="tbl">
              <thead><tr><th>{tx('Truckload')}</th><th className="hidden md:table-cell">{tx('Project')}</th><th className="hidden sm:table-cell">{tx('Truck')}</th><th className="text-end">{tx('Pieces')}</th><th className="hidden text-end sm:table-cell">{tx('Weight')}</th><th>{view === 'yard' ? tx('Planned for') : view === 'road' ? tx('Left on') : tx('Arrived on')}</th></tr></thead>
              <tbody>{firstRows(list, sp).map((b) => { const s = sum.get(b.id), n = b.sent_on && !b.arrived_on ? dayDiff(b.sent_on, today) : 0, on = view === 'yard' ? b.planned_on : view === 'road' ? b.sent_on : b.arrived_on; return (
                <tr key={b.id} className={sel?.id === b.id ? 'bg-gold/10' : ''}><td><Link href={url({ v: view, id: b.id })} scroll={false} className="block hover:text-gold"><span className="block whitespace-nowrap font-medium">{b.number}</span><span className="block text-[12px] text-muted md:hidden">{projects.of(b.project_id)?.name}</span><span className="block text-[12px] text-muted sm:hidden">{b.plate}</span></Link></td>
                  <td className="hidden md:table-cell">{projects.of(b.project_id)?.name}</td><td className="hidden sm:table-cell">{b.plate ? <>{b.plate}{b.driver && <span className="block text-[12px] text-muted">{b.driver}</span>}</> : <span className="text-muted">{tx('not known yet')}</span>}</td><td className="text-end tabular-nums">{s?.n ?? 0}{s?.fix ? <span className="block text-[12px] text-danger">{tx('{n} damaged', { n: s.fix })}</span> : null}</td><td className="hidden text-end tabular-nums sm:table-cell">{kilos(s?.kg ?? 0)}</td>
                  <td><span className="tabular-nums">{on ? fmtDay(on) : '—'}</span>{n > 3 && <span className="ms-2"><Pill tone="warn">{tx('{n} days on the road', { n })}</Pill></span>}{view === 'yard' && on && on < today && <span className="ms-2"><Pill tone="warn">{tx('{n} days late', { n: dayDiff(on, today) })}</Pill></span>}</td></tr>); })}</tbody></table><MoreRows of={list.length} /></div>}
          </section>
        </>}
      </div>
      {sel && <LoadPanel />}
    </div>);

  function LoadPanel() {
    const b = sel!, st = stateOf(b), at = url({ v: view, id: b.id }), truck = gate?.find((g) => g.id === b.truck_id), H = () => <><input type="hidden" name="id" value={b.id} /><input type="hidden" name="back" value={at} /></>, edit = !!sp.edit && can && st !== 'here';
    const zones = [...new Set(pieces.map((p) => p.zone_name ?? ''))];
    const Row = ({ p, children }: { p: Piece; children?: React.ReactNode }) => <><span className="min-w-0"><Link href={`/app/fabrication/pieces?id=${p.id}`} className="font-medium hover:text-gold">{p.mark}</Link><span className="block text-[12px] text-muted">{[p.name, p.size, p.weight_kg ? kilos(p.weight_kg) : ''].filter(Boolean).join(' · ')}</span>{p.fix && <span className="block text-[12px] text-danger">{fixText(p.fix)}</span>}</span>{children}</>;
    return (
      <SidePanel wide title={tx('Truckload {n}', { n: b.number })} sub={[projects.of(b.project_id)?.name, tx('{n} pieces, {w}', { n: mine.n, w: kilos(mine.kg) })].filter(Boolean).join(' · ')} close={url({ v: view })} actions={can && st !== 'here' && !edit && <Link href={`${at}&edit=1`} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}>
        {edit ? <form action={saveLoad} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={b.id} />
          <Field label={tx('Planned for')}><DateField name="planned_on" defaultValue={b.planned_on ?? ''} /></Field><Field label={tx('Number plate')}><input name="plate" maxLength={40} defaultValue={b.plate ?? ''} className="input" /></Field><Field label={tx('Driver')}><input name="driver" maxLength={120} defaultValue={b.driver ?? ''} className="input" /></Field>
          {(gate?.length ?? 0) > 0 ? <Field label={tx('Request at the gate')} hint={tx('Its hours at the gate are kept there')}><Select name="truck_id" defaultValue={b.truck_id ?? ''} className="input"><option value="">—</option>{gate!.map((g) => <option key={g.id} value={g.id}>{[g.number, g.plate, g.requested_at ? fmtDateTime(g.requested_at) : ''].filter(Boolean).join(' · ')}</option>)}</Select></Field> : <input type="hidden" name="truck_id" value={b.truck_id ?? ''} />}
          <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={1000} defaultValue={b.note ?? ''} className="input" /></Field><button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
        : <div className="space-y-5">
          <Props rows={[[tx('Truck'), [b.plate, b.driver].filter(Boolean).join(' · ') || tx('not known yet')], [tx('Planned for'), b.planned_on ? fmtDay(b.planned_on) : false], [tx('Left on'), b.sent_on ? fmtDay(b.sent_on) : false], [tx('Arrived on'), b.arrived_on ? fmtDay(b.arrived_on) : false], [tx('Request at the gate'), truck ? <Link key="t" href="/app/site/arac" className="text-gold hover:underline">{truck.number}</Link> : false], [tx('Note'), b.note ?? false]]} />
          {st === 'yard' && <><form action={takeOff}>{pieces.length ? <><div className="flex items-center justify-between gap-3 border-b border-border/70 pb-2">{can ? <SelectAll name="piece" /> : <span />}{can && <button className="btn-ghost">{tx('Take the ticked ones off')}</button>}</div><H />
              {zones.map((z) => <div key={z}>{(z || zones.length > 1) && <p className="mt-3 text-[12px] font-semibold text-muted">{z || tx('Without a zone')}</p>}<ul className="divide-y divide-border/60">{pieces.filter((p) => (p.zone_name ?? '') === z).map((p) => <li key={p.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2 text-[13px]">{can ? <input type="checkbox" name="piece" value={p.id} aria-label={p.mark} className="h-4 w-4" /> : <span />}<Row p={p} /><span className="tabular-nums text-muted">{p.seq ? `#${p.seq}` : ''}</span></li>)}</ul></div>)}</> : <Empty compact title={tx('Nothing is on this truck yet')} action={<Link href={`/app/fabrication/pieces?p=${b.project_id}&at=ready`} className="btn-ghost">{tx('Ready to ship')}</Link>} />}</form>
            {can && pieces.length > 0 && <form action={sendLoad} className="flex flex-wrap items-end gap-2 rounded-xl border border-border p-3"><H /><span className="w-40"><Field label={tx('Left on')}><DateField name="on" defaultValue={today} /></Field></span><button className="btn-gold">{tx('The truck has left')}</button></form>}</>}
          {st === 'road' && can && <form action={arriveLoad} className="space-y-3"><H /><p className="text-[13px] text-muted">{tx('Check the truck against the list. What is not marked counts as arrived in order.')}</p>
            <ul className="divide-y divide-border/60">{pieces.map((p) => <li key={p.id} className="grid grid-cols-1 items-center gap-2 py-2 text-[13px] sm:grid-cols-[minmax(0,1fr)_180px_minmax(0,1fr)]"><Row p={p} /><select name={`r_${p.id}`} defaultValue="ok" aria-label={tx('How {m} arrived', { m: p.mark })} className="input"><option value="ok">{tx('In order')}</option><option value="missing">{tx('Not on the truck')}</option><option value="damaged">{tx('Damaged')}</option></select><input name={`w_${p.id}`} maxLength={300} placeholder={tx('What is damaged')} aria-label={tx('What is damaged on {m}', { m: p.mark })} className="input" /></li>)}</ul>
            <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border p-3"><span className="w-40"><Field label={tx('Arrived on')}><DateField name="on" defaultValue={today} /></Field></span><button className="btn-gold">{tx('Save the arrival')}</button></div></form>}
          {(st === 'here' || (st === 'road' && !can)) && <ul className="divide-y divide-border/60">{pieces.map((p) => <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 text-[13px]"><Row p={p} />{p.fix ? <Pill tone="danger">{tx('Damaged')}</Pill> : p.stage === 'set' ? <Pill tone="ok">{tx('Erected')}</Pill> : <span className="text-[12px] text-muted">{p.zone_name}</span>}</li>)}</ul>}
          <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Photos and papers')}</p><Files supabase={supabase} type="fb_load" id={b.id} back={at} can={can} /></div>
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">{pieces.length > 0 && <a href={`/api/label/sevk/${b.id}`} target="_blank" className="btn-ghost">{tx('Print the packing list')}</a>}
            {can && <form action={backLoad}><H />{st === 'yard' ? <DeleteButton what={b.number} className="btn-ghost text-danger" message={tx('The pieces on it go back to the yard.')}>{tx('Delete')}</DeleteButton> : <ConfirmButton className="btn-ghost" title={st === 'here' ? tx('Take the arrival back?') : tx('Take the departure back?')} message={st === 'here' ? tx('All pieces of the load are on the road again.') : tx('The truck stands in the yard again.')} confirmLabel={tx('Take back')}>{st === 'here' ? tx('Take the arrival back') : tx('Take the departure back')}</ConfirmButton>}</form>}</div>
        </div>}
      </SidePanel>);
  }
}
