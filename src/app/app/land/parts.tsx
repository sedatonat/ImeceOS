import Link from 'next/link';
import { Empty, Pill } from '@/components/ui';
import { fmtDay, fmtNum } from '@/lib/format';
import { kmText, STATE_NAME, STATES, type Front, type Need, type Parcel, type State, type Way } from '@/lib/land';
import { tx } from '@/lib/tx';

export const NoSight = () => <div className="card"><Empty title={tx('Talks, payments and complaints are not shown to you')} text={tx('That needs the permission “Land: see owners, talks, payments and complaints”.')} action={<Link href="/app/land" className="btn-ghost">{tx('Where may the crew work?')}</Link>} /></div>;
/** Green may be entered, red may not; what is agreed is on its way to green. */
export const STATE_BG: Record<State, string> = { free: 'bg-ok', agreed: 'bg-ok/45', talks: 'bg-gold/70', court: 'bg-danger', new: 'bg-muted/45', back: 'bg-muted/25' };
export const span = (p: Pick<Parcel, 'km_from' | 'km_to'>) => (p.km_from === null || p.km_to === null ? null : `${kmText(p.km_from)} – ${kmText(p.km_to)}`);

/** Will the land be there on the day the crew comes? */
export function NeedPill({ n, p, today }: { n?: Need; p: Parcel; today: string }) {
  if (p.state === 'free') return <Pill tone="ok">{tx('free')}</Pill>;
  if (p.state === 'back') return <Pill>{tx('given back')}</Pill>;
  if (!n) return <span className="text-muted">{tx('no crew is on its way')}</span>;
  if (!n.stop) return <Pill tone="ok">{tx('in time')}</Pill>;
  if (n.on <= today) return <Pill tone="danger">{tx('the crew stands here')}</Pill>;
  return n.days ? <Pill tone="danger">{tx('{n} working days late', { n: n.days })}</Pill> : <Pill tone="danger">{tx('no day is known')}</Pill>;
}
function stopText(w: Way): string {
  const s = w.stop!;
  if (w.stands) return s.days ? tx('It stands still at {km} since {d}: parcel {p} is expected in {n} working days.', { km: kmText(s.km), d: fmtDay(s.on), p: s.parcel.name, n: s.days }) : tx('It stands still at {km} since {d}: nobody knows when parcel {p} will be free.', { km: kmText(s.km), d: fmtDay(s.on), p: s.parcel.name });
  return s.days ? tx('It gets to {km} by {d}. Parcel {p} is expected {n} working days later.', { km: kmText(s.km), d: fmtDay(s.on), p: s.parcel.name, n: s.days }) : tx('It gets to {km} by {d}. Nobody knows when parcel {p} will be free.', { km: kmText(s.km), d: fmtDay(s.on), p: s.parcel.name });
}
/** One sentence about a crew: how far it gets, and what stops it. */
export function wayText(f: Front, w: Way, today: string): string {
  if (f.closed_on) return tx('This crew has finished here.');
  const s = w.stop, hole = w.gap && tx('No parcel is entered from {a} to {b}, so nobody knows whether the crew may go in there.', { a: kmText(w.gap.from), b: kmText(w.gap.to) });
  if (hole) return s ? `${hole} ${stopText(w)}` : hole;
  if (!s) return w.free < 0.0005 ? tx('It has reached the end of its stretch.') : tx('The way is free up to the end at {km}, about {n} working days.', { km: kmText(f.km_to), n: w.freeDays });
  return stopText(w);
}

/** The route as it is pegged out: what may be entered, and how far each crew gets. */
export function Route({ parcels, crews, today, sel, parcelHref, crewHref }: { parcels: Parcel[]; crews: { f: Front; w: Way }[]; today: string; sel?: string; parcelHref: (id: string) => string; crewHref: (id: string) => string }) {
  const on = parcels.filter((p) => p.km_from !== null && p.km_to !== null), ends = [...on.flatMap((p) => [p.km_from!, p.km_to!]), ...crews.flatMap(({ f }) => [f.km_from, f.km_to])], from = Math.min(...ends), to = Math.max(...ends), size = Math.max(0.001, to - from);
  const at = (km: number) => `${((km - from) / size) * 100}%`, wide = (a: number, b: number) => `${(Math.abs(b - a) / size) * 100}%`, step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100].find((s) => size / s <= 8) ?? 200, ticks: number[] = [];
  for (let k = Math.ceil(from / step - 1e-6) * step; k <= to + 1e-6; k += step) ticks.push(k);
  const row = 'grid grid-cols-1 items-center gap-x-4 gap-y-1 sm:grid-cols-[190px_minmax(0,1fr)]';
  return (
    <div className="space-y-2">
      {crews.map(({ f, w }) => { const end = w.gap?.from ?? w.stop?.km ?? f.km_to; return (
        <div key={f.id} className={row}>
          <Link href={crewHref(f.id)} scroll={false} className={`min-w-0 text-[13px] hover:text-gold ${sel === f.id ? 'text-gold' : ''}`}><span className="block truncate font-medium">{f.name}</span><span className={`block text-[12px] ${w.stands ? 'text-danger' : w.gap ? 'text-warn' : 'text-muted'}`}>{w.stands ? tx('the crew stands still') : w.gap ? tx('no parcel entered after {km}', { km: kmText(w.gap.from) }) : w.stop ? tx('free for {n} working days', { n: w.freeDays }) : tx('nothing stops it')}</span></Link>
          <Link href={crewHref(f.id)} scroll={false} aria-label={wayText(f, w, today)} title={wayText(f, w, today)} className="relative block h-6">
            <span aria-hidden className="absolute top-1/2 h-px -translate-y-1/2 bg-border" style={{ left: at(Math.min(f.km_from, f.km_to)), width: wide(f.km_from, f.km_to) }} />
            <span aria-hidden className="absolute top-1/2 h-[8px] -translate-y-1/2 rounded-sm bg-ok" style={{ left: at(Math.min(w.here, end)), width: wide(w.here, end), minWidth: 2 }} />
            <span aria-hidden className={`absolute top-1/2 h-[18px] w-[6px] -translate-x-1/2 -translate-y-1/2 rounded-sm ${w.stands ? 'bg-danger' : 'bg-ink'}`} style={{ left: at(w.here) }} />
            {w.stop && !w.stands && <span aria-hidden className="absolute top-1/2 h-[14px] w-[4px] -translate-x-1/2 -translate-y-1/2 rounded-sm bg-danger" style={{ left: at(w.stop.km) }} />}
          </Link>
        </div>); })}
      <div className={row}>
        <span className="hidden text-[12px] text-muted sm:block">{tx('Parcels')}</span>
        <div>
          <div className="relative h-[34px] overflow-hidden rounded-md track">{on.map((p) => <Link key={p.id} href={parcelHref(p.id)} scroll={false} aria-label={`${p.name}: ${STATE_NAME[p.state]}`} title={`${p.name} · ${span(p)} · ${STATE_NAME[p.state]}`} className={`absolute border-e border-canvas/70 hover:opacity-75 ${STATE_BG[p.state]} ${sel === p.id ? 'z-10 ring-2 ring-ink' : ''}`} style={{ left: at(p.km_from!), width: wide(p.km_from!, p.km_to!), top: p.side === 'right' ? 17 : 0, height: p.side === 'both' ? 34 : 17 }} />)}</div>
          <div className="relative mt-1 h-4 text-[11px] tabular-nums text-muted">{ticks.map((k, i) => <span key={i} className={`absolute whitespace-nowrap ${i % 2 && ticks.length > 5 ? 'hidden sm:block' : ''} ${k - from < size * 0.04 ? '' : to - k < size * 0.04 ? '-translate-x-full' : '-translate-x-1/2'}`} style={{ left: at(k) }}>{step >= 1 ? tx('km {n}', { n: fmtNum(k, 0) }) : kmText(k)}</span>)}</div>
        </div>
      </div>
    </div>);
}
export function Legend({ parcels }: { parcels: Parcel[] }) {
  return <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">{[...STATES].reverse().map((s) => ({ s, n: parcels.filter((p) => p.state === s).length })).filter((x) => x.n).sort((a, b) => (a.s === 'free' ? -1 : b.s === 'free' ? 1 : 0)).map(({ s, n }) => <li key={s} className="flex items-center gap-2"><span aria-hidden className={`h-[10px] w-[10px] rounded-sm ${STATE_BG[s]}`} />{STATE_NAME[s]} <b className="tabular-nums text-ink">{n}</b></li>)}</ul>;
}
