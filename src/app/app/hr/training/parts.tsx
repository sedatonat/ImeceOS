import { AlertTriangle, CalendarCheck, Check, Clock, Minus, OctagonX } from 'lucide-react';
import { fmtDay } from '@/lib/format';
import { PAPER_STATE, type PaperCell, type PaperState } from '@/lib/papers';
import { tx } from '@/lib/tx';

export const ICON: Record<PaperState, typeof Check> = { ok: Check, soon: Clock, expired: OctagonX, missing: AlertTriangle, exempt: Minus };
const INK: Record<PaperState, string> = { ok: 'text-muted', soon: 'text-gold', expired: 'text-danger', missing: 'text-warn', exempt: 'text-muted' };

/** One paper of one person: a sign and a date, never colour alone. */
export function Cell({ c, focus }: { c: PaperCell | undefined; focus?: boolean }) {
  if (!c) return <span className="text-muted" aria-label={tx('Not asked for')}>·</span>;
  const I = ICON[c.state], text = c.state === 'missing' ? tx('none') : c.state === 'exempt' ? tx('not needed') : c.until ? fmtDay(c.until) : tx('for good');
  return (
    <span className={`inline-flex flex-col ${focus ? 'font-medium' : ''}`}>
      <span className={`inline-flex items-center gap-1 whitespace-nowrap tabular-nums ${INK[c.state]}`} title={PAPER_STATE[c.state]}><I size={13} className="shrink-0" aria-label={PAPER_STATE[c.state]} />{text}</span>
      {(c.booked || c.asked) && c.state !== 'ok' && <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] text-muted"><CalendarCheck size={11} aria-hidden />{c.booked ? tx('training {d}', { d: fmtDay(c.booked) }) : tx('asked {d}', { d: fmtDay(c.asked!) })}</span>}
    </span>);
}
/** What the signs mean. */
export const Legend = () => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px]">{(Object.keys(ICON) as PaperState[]).map((k) => { const I = ICON[k]; return <li key={k} className={`inline-flex items-center gap-1 ${INK[k]}`}><I size={13} aria-hidden />{PAPER_STATE[k]}</li>; })}</ul>);
