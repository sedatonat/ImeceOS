import Link from 'next/link';
import { Bus, Combine, Users, Wallet } from 'lucide-react';
import DateField from '@/components/DateField';
import { Bar, Empty, Field, Pill, Section, SidePanel, Stat, StatGrid, MoreFields, Select } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay, fmtNum, amountInput } from '@/lib/format';
import { joinable, routeStats, type RouteStat } from '@/lib/camp';
import { loadProjects } from '@/lib/design-server';
import { loadRides, loadRouteCosts, loadRoutes } from '@/lib/camp-server';
import { addDays } from '@/lib/claims';
import { loadVendors } from '@/lib/completions-server';
import { numberInput } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { ProjectPick, ProjectSelect } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { saveRides, saveRoute } from '../actions';

type SP = { p?: string; id?: string; count?: string; d?: string };

/** Shuttles: how full each bus is, what a seat really costs, and which two could be one. */
export default async function Shuttles(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst(), [projects, rights, vendors, routes, costs, rides] = await Promise.all([loadProjects(supabase), loadRights(supabase, 'camp'), loadVendors(supabase), loadRoutes(supabase), loadRouteCosts(supabase), loadRides(supabase, today)]);
  const all = routeStats(routes, rides, costs), list = all.filter((r) => !sp.p || r.project_id === sp.p), live = list.filter((r) => r.is_active), joins = joinable(live), can = rights.has('camp.shuttles.change'), money = rights.has('camp.charges.view');
  const seats = live.reduce((a, r) => a + r.seats, 0), riders = live.reduce((a, r) => a + r.avg, 0), sel = all.find((r) => r.id === sp.id), name = (id: string) => { const p = projects.of(id); return p ? `${p.job_no} · ${p.name}` : '—'; };
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ p: sp.p, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/camp/shuttles${x.size ? `?${x}` : ''}`; };
  const by = projects.list.map((p) => ({ p, rs: list.filter((r) => r.project_id === p.id).sort((a, b) => a.leaves_at.localeCompare(b.leaves_at)) })).filter((x) => x.rs.length), fill = (r: RouteStat) => (r.seats ? Math.round((r.avg / r.seats) * 100) : 0);
  const cheap = live.filter((r) => r.perHead !== null).sort((a, b) => b.perHead! / b.price! - a.perHead! / a.price!)[0], day = /^\d{4}-\d{2}-\d{2}$/.test(sp.d ?? '') ? sp.d! : today, riding = (r: string) => rides.find((x) => x.route_id === r && x.day === day)?.riders;
  return (
    <div>
      <PageTitle title={tx('Shuttles')} sub={tx('How full the buses are and what a seat costs')}>
        <ProjectPick list={projects.live} cur={sp.p} />
        {can && <Link href={url({ id: 'new' })} scroll={false} className="btn-ghost">{tx('New route')}</Link>}
        {can && live.length > 0 && <Link href={url({ count: '1' })} scroll={false} className="btn-gold">{tx("Enter today's passengers")}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!list.length ? <div className="card"><Empty icon={Bus} title={tx('No shuttle route yet')} text={tx('Enter each bus once: where it leaves, when, and how many seats. After that only the number of passengers is needed.')} action={can && <Link href={url({ id: 'new' })} className="btn-gold">{tx('Add the first route')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('Buses a day')} value={live.length} icon={Bus} sub={tx('{n} seats', { n: seats })} />
            <Stat label={tx('Seats in use')} value={seats ? tx('{n}%', { n: Math.round((riders / seats) * 100) }) : '—'} icon={Users} tone={seats && riders / seats < 0.6 ? 'warn' : undefined} sub={tx('{n} passengers on an average day', { n: Math.round(riders) })} />
            <Stat label={tx('Two could be one')} value={joins.length} icon={Combine} tone={joins.length ? 'gold' : undefined} sub={joins.length ? tx('same place, same half hour') : tx('nothing to join')} href={joins.length ? '#join' : undefined} />
            {money && cheap ? <Stat label={tx('Dearest seat')} value={`${fmtNum(cheap.perHead!)} ${cheap.currency}`} icon={Wallet} sub={tx('{r}, a person a day', { r: cheap.name })} href={url({ id: cheap.id })} /> : <Stat label={tx('Emptiest bus')} value={live.length ? tx('{n}%', { n: Math.min(...live.filter((r) => r.days).map(fill)) }) : '—'} icon={Users} sub={[...live].filter((r) => r.days).sort((a, b) => fill(a) - fill(b))[0]?.name ?? ''} />}
          </StatGrid>

          {joins.length > 0 && <div id="join" className="scroll-mt-4"><Section title={tx('These could share a bus')} sub={tx('Even on their busiest day all passengers fit into the larger one')} pad={false}>
            <ul className="divide-y divide-border/60">{joins.map((j) => <li key={j.keep.id} className="grid grid-cols-1 items-center gap-x-5 gap-y-1 px-4 py-3 text-[13px] lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_280px]">
              <span className="min-w-0"><span className="block text-[14px] font-medium">{j.keep.name} + {j.drop.name}</span><span className="block text-[12px] text-muted">{name(j.keep.project_id)}</span></span>
              <span className="text-muted">{tx('{a} and {b}, both to {p}', { a: j.keep.leaves_at.slice(0, 5), b: j.drop.leaves_at.slice(0, 5), p: j.keep.to_place })}</span>
              <span className="lg:text-end">{tx('{n} people, {s} seats', { n: j.riders, s: j.keep.seats })}{money && j.saves ? <span className="block font-medium text-ok">{tx('saves about {v} a month', { v: `${fmtNum(j.saves * 26)} ${j.drop.currency}` })}</span> : null}</span></li>)}</ul></Section></div>}

          {by.map(({ p, rs }) => <Section key={p.id} title={p.name} sub={p.job_no} pad={false}>
            <ul className="divide-y divide-border/60">{rs.map((r) => <li key={r.id}><Link href={url({ id: r.id })} scroll={false} className="grid grid-cols-1 items-center gap-x-5 gap-y-1.5 px-4 py-2.5 text-[13px] hover:bg-gold/5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_190px]">
              <span className="min-w-0"><span className="block text-[14px] font-medium">{r.name}{!r.is_active && <> <Pill>{tx('stopped')}</Pill></>}</span><span className="block text-[12px] text-muted">{r.from_place} → {r.to_place}</span></span>
              <span className="tabular-nums text-muted">{r.leaves_at.slice(0, 5)}{r.back_at && ` – ${r.back_at.slice(0, 5)}`}{r.plate && ` · ${r.plate}`}</span>
              <span>{r.days ? <Bar value={r.avg} max={r.seats} tone={fill(r) >= 95 ? 'danger' : fill(r) < 55 ? 'warn' : 'gold'} ticks={false} /> : null}<span className="mt-1 block text-[12px] tabular-nums text-muted">{r.days ? tx('{a} of {b} seats on average', { a: Math.round(r.avg), b: r.seats }) : tx('{n} seats, not counted yet', { n: r.seats })}</span></span>
              <span className="tabular-nums lg:text-end">{money && r.perHead !== null ? tx('{v} a person', { v: `${fmtNum(r.perHead)} ${r.currency}` }) : r.last ? tx('{n} on {d}', { n: r.last.riders, d: fmtDay(r.last.day) }) : ''}</span></Link></li>)}</ul></Section>)}
        </>}
      </div>

      {sp.count && can && <SidePanel title={tx('Passengers')} sub={tx('Count once in the morning; the way back is taken as the same.')} close={url({})}>
        <form className="mb-4 flex items-end gap-2" data-nodraft>{sp.p && <input type="hidden" name="p" value={sp.p} />}<input type="hidden" name="count" value="1" /><Field label={tx('Day')}><DateField name="d" defaultValue={day} /></Field><button className="btn-ghost">{tx('Show')}</button></form>
        <form action={saveRides} className="space-y-4"><input type="hidden" name="day" value={day} /><input type="hidden" name="back" value={url({})} />
          {by.map(({ p, rs }) => { const on = rs.filter((r) => r.is_active); return on.length > 0 && <div key={p.id}><p className="mb-1 text-[12px] font-semibold text-muted">{p.name}</p><ul className="divide-y divide-border/60">{on.map((r) => <li key={r.id} className="flex min-h-[48px] items-center justify-between gap-3 text-[14px]"><label htmlFor={`n_${r.id}`} className="min-w-0">{r.name}<span className="block text-[12px] text-muted">{r.leaves_at.slice(0, 5)} · {tx('{n} seats', { n: r.seats })}</span></label><input type="hidden" name="route" value={r.id} /><input id={`n_${r.id}`} name={`n_${r.id}`} inputMode="numeric" defaultValue={numberInput(riding(r.id))} placeholder={r.days ? String(Math.round(r.avg)) : ''} className="input !w-20 text-end tabular-nums" /></li>)}</ul></div>; })}
          <button className="btn-gold w-full">{tx('Save')}</button></form>
      </SidePanel>}

      {sp.id && (sel || sp.id === 'new') && <SidePanel title={sel ? sel.name : tx('New route')} sub={sel && name(sel.project_id)} close={url({})}>
        {sel && sel.days > 0 && <div className="mb-5"><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Passengers of the last days')}</p><ul className="space-y-1">{rides.filter((x) => x.route_id === sel.id).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 8).map((x) => <li key={x.day} className="grid grid-cols-[92px_minmax(0,1fr)_40px] items-center gap-3 text-[12px]"><span className="tabular-nums text-muted">{fmtDay(x.day)}</span><Bar value={x.riders} max={sel.seats} ticks={false} /><span className="text-end tabular-nums">{x.riders}</span></li>)}</ul></div>}
        {can ? <form action={saveRoute} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{sel && <input type="hidden" name="id" value={sel.id} />}
          <Field label={tx('Project')} required wide><ProjectSelect list={projects.live} value={sel?.project_id ?? sp.p} required /></Field>
          <Field label={tx('Name of the route')} required wide><input name="name" required maxLength={80} defaultValue={sel?.name} className="input" /></Field>
          <Field label={tx('Leaves from')} required><input name="from_place" required maxLength={80} defaultValue={sel?.from_place} className="input" /></Field>
          <Field label={tx('Goes to')} required><input name="to_place" required maxLength={80} defaultValue={sel?.to_place} className="input" /></Field>
          <Field label={tx('Leaves at')} required><input type="time" name="leaves_at" required defaultValue={sel?.leaves_at.slice(0, 5)} className="input" /></Field>
          <Field label={tx('Back at')}><input type="time" name="back_at" defaultValue={sel?.back_at?.slice(0, 5)} className="input" /></Field>
          <Field label={tx('Seats')} required><input name="seats" required inputMode="numeric" defaultValue={numberInput(sel?.seats ?? 46)} className="input" /></Field>
          {money && <><Field label={tx('Price of a day')}><input name="day_price" inputMode="decimal" defaultValue={amountInput(sel?.price, 6)} className="input" /></Field><Field label={tx('Currency')}><Select name="currency" defaultValue={sel?.currency ?? 'TRY'} className="input">{['TRY', 'EUR', 'USD'].map((c) => <option key={c}>{c}</option>)}</Select></Field></>}
          <MoreFields what={[tx('Plate'), tx('Bus company'), tx('This route has been stopped')].join(', ')}>
            <Field label={tx('Plate')}><input name="plate" maxLength={20} defaultValue={sel?.plate ?? ''} className="input" /></Field>
            <Field label={tx('Bus company')} wide><Select name="vendor_id" defaultValue={sel?.vendor_id ?? ''} className="input"><option value="">{tx('Our own vehicle')}</option>{vendors.list.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field>
            {sel && <label className="flex min-h-[44px] items-center gap-2 text-[13px] sm:col-span-full"><input type="checkbox" name="stopped" defaultChecked={!sel.is_active} className="h-4 w-4" />{tx('This route has been stopped')}</label>}
          </MoreFields>
          <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form> : <p className="text-[13px] text-muted">{tx('Routes are changed with the permission “Shuttles: routes and passengers”.')}</p>}
      </SidePanel>}
    </div>
  );
}
