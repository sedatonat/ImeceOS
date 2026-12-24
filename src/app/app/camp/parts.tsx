import Link from 'next/link';
import { Empty } from '@/components/ui';
import type { Camp, Room, Sleeper, State } from '@/lib/camp';
import type { Camps } from '@/lib/camp-server';
import { fmtDay } from '@/lib/format';
import { tx } from '@/lib/tx';

/** Camp chooser of the module; the other filters stay as they are. */
export function CampPick({ camps, cur, keep = {}, one }: { camps: Camps; cur?: string; keep?: Record<string, string | undefined>; one?: boolean }) {
  if (camps.list.length < 2) return null;
  return (
    <form className="flex items-center gap-2" data-nodraft>
      {Object.entries(keep).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      <select name="c" defaultValue={cur ?? ''} aria-label={tx('Camp')} className="input !w-56">{!one && <option value="">{tx('All camps')}</option>}{camps.list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <button className="btn-ghost">{tx('Show')}</button>
    </form>
  );
}
export const NoCamp = ({ can }: { can: boolean }) => (
  <div className="card"><Empty title={tx('No camp yet')} text={can ? tx('Enter the camp, its rooms and what a night costs. It takes a few minutes; rooms are added floor by floor in one go.') : tx('Nobody has set up a camp. That needs the permission “Camp: camps, rooms and prices”.')} action={can && <Link href="/app/camp/setup?new=1" className="btn-gold">{tx('Set up the first camp')}</Link>} /></div>
);

/** Why somebody should look at this bed, in one sentence. */
export const why = (p: Pick<Sleeper, 'state' | 'since'>) => p.state === 'gone' ? tx('Left the company on {d}', { d: fmtDay(p.since) }) : p.state === 'booked' ? tx('Kept since {d}, has not come', { d: fmtDay(p.since) })
  : p.state === 'over' ? tx('Should have moved out on {d}', { d: fmtDay(p.since) }) : p.state === 'away' ? tx('On leave since {d}', { d: fmtDay(p.since) }) : tx('Here since {d}', { d: fmtDay(p.since) });

const DOT: Record<'own' | 'firm' | 'free' | 'booked' | 'check', string> = { own: 'bg-accent', firm: 'bg-gold', free: 'border border-muted/60', booked: 'border-2 border-accent', check: 'bg-danger' };
export const Dot = ({ k }: { k: keyof typeof DOT }) => <span aria-hidden className={`inline-block h-[9px] w-[9px] rounded-full ${DOT[k]}`} />;
export const dotOf = (p: Sleeper | undefined, check: (p: Sleeper) => boolean): keyof typeof DOT => !p ? 'free' : check(p) ? 'check' : p.state === 'booked' ? 'booked' : p.vendor_id ? 'firm' : 'own';
export const Legend = () => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
    {([['own', tx('Our people')], ['firm', tx('Firms')], ['booked', tx('Kept')], ['free', tx('Free')], ['check', tx('Look at it')]] as const).map(([k, l]) => <li key={k} className="flex items-center gap-1.5"><Dot k={k} />{l}</li>)}
  </ul>
);
/** One room: its number and a dot for every bed. */
export function RoomTile({ r, people, check, href, on }: { r: Room; people: Sleeper[]; check: (p: Sleeper) => boolean; href: string; on: boolean }) {
  const at = new Map(people.map((p) => [p.bed, p])), free = r.beds - people.length;
  return (
    <Link href={href} scroll={false} title={r.closed ? `${r.code}: ${r.closed}` : tx('{r}: {n} free beds', { r: r.code, n: free })} className={`flex min-h-[44px] flex-col justify-center gap-1 rounded-lg border px-2 py-1.5 transition hover:-translate-y-0.5 hover:border-layer/60 ${on ? 'border-gold bg-gold/10' : r.closed ? 'border-dashed border-border bg-surface-2/60' : 'border-border bg-surface-2/40'}`}>
      <span className={`text-[12px] font-medium tabular-nums ${r.closed ? 'text-muted line-through' : ''}`}>{r.code}</span>
      <span className="flex flex-wrap gap-[3px]">{r.closed && !people.length ? <span className="text-[10px] leading-none text-muted">{tx('closed')}</span> : Array.from({ length: r.beds }, (_, i) => <Dot key={i} k={dotOf(at.get(i + 1), check)} />)}</span>
    </Link>
  );
}
export const STATES: State[] = ['in', 'booked', 'away', 'gone', 'over'];
export const campHref = (c: Camp | null | undefined, path = '') => `/app/camp${path}${c ? `?c=${c.id}` : ''}`;
