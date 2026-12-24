import Link from 'next/link';
import { Building2 } from 'lucide-react';
import { Empty, type Tone } from '@/components/ui';
import { facade, pctPaid, STATE_NAME, unitName, type BoardRow, type Building, type Money, type State, type Unit } from '@/lib/property';
import type { Buildings } from '@/lib/property-server';
import { tx } from '@/lib/tx';
import { short } from '../tender/parts';

export { short };
/** Currencies are never added together: "345 M TRY + 2 M EUR", the largest first. */
export const sums = (rows: [currency: string, amount: number][]) => {
  const by = new Map<string, number>();
  for (const [c, v] of rows) by.set(c, (by.get(c) ?? 0) + v);
  const l = [...by].filter(([, v]) => Math.abs(v) > 0.5).sort((a, b) => b[1] - a[1]);
  return l.length ? l.map(([c, v]) => short(v, c)).join(' + ') : short(0, rows[0]?.[0] ?? '');
};
/** Building chooser of the module; the other filters stay as they are. */
export function BuildingPick({ buildings, cur, keep = {} }: { buildings: Buildings; cur?: string; keep?: Record<string, string | undefined> }) {
  if (buildings.list.length < 2) return null;
  return (
    <form className="flex items-center gap-2" data-nodraft>
      {Object.entries(keep).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      <select name="b" defaultValue={cur ?? ''} aria-label={tx('Building')} className="input !w-56"><option value="">{tx('All buildings')}</option>{buildings.list.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      <button className="btn-ghost">{tx('Show')}</button>
    </form>);
}
export const NoBuilding = ({ can }: { can: boolean }) => (
  <div className="card"><Empty icon={Building2} title={tx('No building yet')} text={can ? tx('Enter a building and add its units floor by floor; a block of 48 flats takes a minute.') : tx('Nobody has entered a building. That needs the permission “Property: buildings, units and prices”.')} action={can && <Link href="/app/property/setup?new=1" className="btn-gold">{tx('Add a building')}</Link>} /></div>);
/** Buyers, tenants and amounts are for those who may see them. */
export const NoSight = () => <div className="card"><Empty title={tx('Buyers, tenants and amounts are not shown to you')} text={tx('That needs the permission “Property: see buyers, tenants and amounts”. The unit board is open to everybody in the company.')} action={<Link href="/app/property" className="btn-ghost">{tx('Open the unit board')}</Link>} /></div>;

/** The strip on the left of a unit; what can still be sold or rented stands out, what is taken is pressed in. */
const STRIP: Record<State, string> = { for_sale: 'bg-ok', for_rent: 'bg-accent', held: 'bg-gold', leaving: 'bg-warn', rented: 'bg-accent/50', sold: 'bg-ink/50', own: 'bg-muted/40', landowner: 'bg-muted/40' };
export const STATE_TONE: Record<State, Tone> = { for_sale: 'ok', for_rent: 'info', held: 'gold', leaving: 'warn', rented: 'info', sold: 'muted', own: 'muted', landowner: 'muted' };
const OPEN: State[] = ['for_sale', 'for_rent', 'held', 'leaving'];
export const Strip = ({ s }: { s: State }) => <span aria-hidden className={`inline-block h-[14px] w-[4px] rounded-full ${STRIP[s]}`} />;
/** How many units of a building are free and taken, in the colours of the board. */
export const Split = ({ counts }: { counts: { k: State; n: number }[] }) => <span className="flex h-[10px] gap-[2px] overflow-hidden rounded-full track">{counts.map((x) => <span key={x.k} title={`${STATE_NAME[x.k]}: ${x.n}`} className={STRIP[x.k]} style={{ flexGrow: x.n, flexBasis: 0 }} />)}</span>;
export const floorName = (f: number) => (f === 0 ? tx('Ground') : f < 0 ? `B${-f}` : String(f));

/** The front of a building. Units are as wide as they are large, compared with their neighbours. */
export function Facade({ building, units, board, money, show, on, href }: { building: Building; units: Unit[]; board: Map<string, BoardRow>; money: Map<string, Money>; show?: State; on?: string; href: (unit: string) => string }) {
  const blocks = facade(units);
  return (
    <div className={`grid grid-cols-1 gap-x-8 gap-y-6 ${blocks.length > 1 ? 'xl:grid-cols-2' : ''}`}>{blocks.map((b) => (
      <div key={b.block || '-'} className="min-w-0">
        {b.block && <p className="mb-2 text-[13px] font-semibold">{tx('Block {b}', { b: b.block })}</p>}
        <div className="space-y-1.5">{b.floors.map((f) => (
          <div key={f.floor} className="flex items-stretch gap-1.5">
            <span className="flex w-[32px] shrink-0 items-center text-[11px] text-muted sm:w-[46px]">{floorName(f.floor)}</span>
            {f.units.map((u) => { const r = board.get(u.id), s: State = r?.state ?? 'own', open = OPEN.includes(s), paid = r?.sale_id ? pctPaid(money.get(r.sale_id)) : null, late = (money.get(r?.sale_id ?? r?.lease_id ?? '')?.late ?? 0) > 0.5;
              const line = s === 'for_sale' || s === 'held' ? short(u.list_price ?? u.list_rent, '') : s === 'for_rent' || s === 'leaving' ? short(u.list_rent, '') : r?.who ?? STATE_NAME[s];
              return (
                <Link key={u.id} href={href(u.id)} scroll={false} title={`${unitName(u)} · ${STATE_NAME[s]}${r?.who ? ` · ${r.who}` : ''}`} style={{ flexGrow: Math.sqrt(Number(u.gross_m2 ?? 100)), flexBasis: 0 }}
                  className={`relative flex min-h-[48px] min-w-0 flex-col justify-center overflow-hidden rounded-lg border py-1.5 pe-1.5 ps-3 transition hover:-translate-y-0.5 ${open ? 'border-border bg-surface' : 'border-border/70 bg-canvas'} ${s === 'landowner' ? 'border-dashed' : ''} ${on === u.id ? 'outline outline-2 outline-gold' : ''} ${show && show !== s ? 'opacity-30' : ''}`}>
                  <span aria-hidden className={`absolute inset-y-1.5 start-1 w-[4px] rounded-full ${STRIP[s]}`} />
                  <span className="flex items-baseline gap-1.5 text-[12px] leading-tight"><span className="font-semibold tabular-nums">{u.code}</span>{u.layout && <span className="truncate text-[11px] text-muted">{u.layout}</span>}{late && <span title={tx('Late payment')} className="ms-auto h-2 w-2 shrink-0 self-center rounded-full bg-danger" />}</span>
                  <span className={`truncate text-[11px] leading-tight tabular-nums ${open ? '' : 'text-muted'}`}>{line}</span>
                  {paid !== null && <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-border/60"><span className="block h-full bg-ink/45" style={{ width: `${paid}%` }} /></span>}
                </Link>); })}
          </div>))}</div>
      </div>))}
      {!blocks.length && <Empty compact title={tx('{b} has no units yet', { b: building.name })} text={tx('Add them floor by floor in the set-up.')} />}
    </div>);
}
