import { fmtNum } from '@/lib/format';
import { fmtDay } from '@/lib/format';
import { verdict, type Verdict } from '@/lib/site-day';
import { tx } from '@/lib/tx';

export const TONE: Record<Verdict, 'ok' | 'danger' | 'muted' | 'gold'> = { won: 'ok', level: 'gold', lost: 'danger', none: 'muted' };
/** Hours with their sign: +12, −8. */
export const signed = (n: number, d = 0) => `${n > 0.5 ? '+' : n < -0.5 ? '−' : ''}${fmtNum(Math.abs(n), d)}`;

/** One column per day: up = hours won, down = hours lost, a dot = nobody wrote a quantity. */
export function Days({ days, h = 40 }: { days: { day: string; earned: number | null; spent: number }[]; h?: number }) {
  const v = days.map((d) => (d.earned === null || d.spent <= 0 ? null : (d.earned - d.spent) / d.spent)), top = Math.max(0.15, ...v.map((x) => Math.abs(x ?? 0))), w = 9, mid = h / 2;
  return (
    <svg viewBox={`0 0 ${days.length * w} ${h}`} width={days.length * w} height={h} role="img" aria-label={tx('Last {n} days', { n: days.length })} className="max-w-full">
      <line x1="0" x2={days.length * w} y1={mid} y2={mid} className="stroke-border" strokeWidth="1" />
      {days.map((d, i) => { const x = v[i], k = verdict(d.earned, d.spent), len = Math.max(2, (Math.abs(x ?? 0) / top) * (mid - 2)); return <g key={d.day}><title>{`${fmtDay(d.day)}: ${x === null ? tx('no quantity') : tx('{h} hours', { h: signed(d.earned! - d.spent) })}`}</title><rect x={i * w} width={w} height={h} y="0" fill="transparent" />
        {x === null ? (d.spent > 0 ? <circle cx={i * w + w / 2} cy={mid} r="1.4" className="fill-current text-muted" /> : null) : <rect x={i * w + 1.5} width={w - 3} rx="1.5" y={x >= 0 ? mid - len : mid} height={len} className={`fill-current ${k === 'lost' ? 'text-danger' : k === 'won' ? 'text-ok' : 'text-gold'}`} />}</g>; })}
    </svg>
  );
}
