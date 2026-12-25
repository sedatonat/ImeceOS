import Link from 'next/link';
import { Empty, Pill } from '@/components/ui';
import { gapWait, tonnes, verdict, WAIT_NAME, WAIT_SAYS, WAITS, type LotState, type LotSum, type Verdict, type Wait, type ZoneSum } from '@/lib/fabrication';
import { fmtNum } from '@/lib/format';
import { tx } from '@/lib/tx';

export const NoSight = () => <div className="card"><Empty title={tx('Pieces and loads are not shown to you')} text={tx('That needs the permission “Fabrication: see pieces, loads and erection zones”.')} action={<Link href="/app" className="btn-ghost">{tx('Home')}</Link>} /></div>;
export const kilos = (kg: number) => (kg >= 10000 ? tx('{n} t', { n: fmtNum(tonnes(kg), 0) }) : kg >= 100 ? tx('{n} t', { n: fmtNum(tonnes(kg), 1) }) : tx('{n} kg', { n: fmtNum(kg, 0) }));

/** Will the shop keep its day? */
export function StatePill({ state, days }: { state: LotState; days: number }) {
  if (state === 'late') return <Pill tone="danger">{tx('{n} days late', { n: days })}</Pill>;
  if (state === 'slow') return <Pill tone="warn">{tx('{n} days late at this pace', { n: days })}</Pill>;
  if (state === 'still') return <Pill tone="warn">{tx('stands still')}</Pill>;
  if (state === 'ok') return <Pill>{tx('{n} days left', { n: days })}</Pill>;
  return <Pill tone={state === 'done' ? 'ok' : 'muted'}>{state === 'done' ? tx('the shop owes nothing') : state === 'closed' ? tx('closed') : state === 'empty' ? tx('no piece yet') : tx('no last day')}</Pill>;
}

/** Colours of the way from the shop to the crane: orange in the shop, dark once it left it, green when it stands. */
export const WAIT_BG: Record<Wait, string> = { begin: '', making: 'bg-gold/45', inspect: 'bg-gold/70', paint: 'bg-gold/85', ready: 'bg-gold', road: 'bg-accent/55', site: 'bg-accent', set: 'bg-ok' };
export function WayBar({ sum, h = 10 }: { sum: LotSum; h?: number }) {
  return <div className="flex w-full gap-px overflow-hidden rounded-md track" style={{ height: h }}>{[...WAITS].reverse().map((w) => { const c = sum.at[w]; return c && w !== 'begin' ? <span key={w} className={WAIT_BG[w]} style={{ width: `${(c.n / Math.max(1, sum.n)) * 100}%` }} title={`${WAIT_NAME[w]}: ${c.n}`} /> : null; })}</div>;
}

export const VERDICT_TONE: Record<Verdict, 'ok' | 'warn' | 'danger' | 'muted'> = { empty: 'muted', done: 'ok', go: 'ok', part: 'warn', wait: 'danger' };
/** In one sentence: may the crane be called, and what stops it? */
export function zoneSays(z: ZoneSum | undefined, days: number | null): string {
  const v = verdict(z), left = z ? z.total - z.set_n : 0;
  if (!z || v === 'empty') return tx('No piece belongs to this zone yet.');
  if (v === 'done') return tx('All {n} pieces are erected.', { n: z.total });
  if (v === 'go') return days ? tx('All {n} pieces that are left lie on site: about {d} days of work.', { n: left, d: fmtNum(days, 1) }) : tx('All {n} pieces that are left lie on site.', { n: left });
  const gap = z.gap_fix ? tx('{m} waits for a correction', { m: z.gap_mark }) : tx('{m} is missing ({w})', { m: z.gap_mark, w: WAIT_SAYS[gapWait(z)] });
  return v === 'wait' ? tx('The very next piece stops it: {gap}.', { gap }) : days ? tx('It can set {n} pieces, about {d} days. Then it stops: {gap}.', { n: z.row_n, d: fmtNum(days, 1), gap }) : tx('It can set {n} pieces. Then it stops: {gap}.', { n: z.row_n, gap });
}
