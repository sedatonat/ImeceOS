import Link from 'next/link';
import { Pill } from '@/components/ui';
import { dayDiff } from '@/lib/claims';
import { blockHref, blockText, isLate, KIND_NAME, KINDS, STATE_NAME, STATE_TONE, type Cell, type Kind, type Sys } from '@/lib/completions';
import { fmtDay } from '@/lib/format';
import { tx } from '@/lib/tx';
import { Left } from '../contracts/parts';

/** Short head of a certificate column: the letters the trade uses, the words under it. */
export const KindHead = ({ k }: { k: Kind }) => <><span className="block">{k}</span><span className="block text-[11px] font-normal normal-case tracking-normal text-muted">{KIND_NAME[k]}</span></>;
export const kindOptions = (kinds: Kind[] = KINDS) => kinds.map((k) => <option key={k} value={k}>{k} · {KIND_NAME[k]}</option>);
export const SystemSelect = ({ list, value, name = 'system_id', none, required }: { list: Sys[]; value?: string | null; name?: string; none?: string; required?: boolean }) => (
  <select name={name} defaultValue={value ?? ''} required={required} className="input"><option value="">{none ?? '—'}</option>{list.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select>
);
const LOOK = { signed: 'border-ok/50 bg-ok/10 text-ok', sent: 'border-warn/50 bg-warn/10 text-warn', ready: 'border-gold/60 bg-gold/10 text-gold', blocked: 'border-border bg-surface-2', waiting: 'border-transparent bg-surface-2/50 text-muted', early: 'border-transparent bg-surface-2/50 text-muted' };

/** One certificate of one system: its day, and the word that matters. */
export function CellBox({ c, href, today, on }: { c: Cell; href: string; today: string; on?: boolean }) {
  const late = isLate(c, today);
  return (
    <Link href={href} scroll={false} aria-current={on ? 'true' : undefined} aria-label={`${c.sys.name}, ${KIND_NAME[c.kind]}: ${STATE_NAME[c.state]}`}
      className={`block min-h-[48px] rounded-lg border px-2.5 py-1.5 text-start transition hover:-translate-y-0.5 ${late ? 'border-danger/50 bg-danger/10 text-danger' : LOOK[c.state]} ${on ? 'ring-2 ring-gold' : ''}`}>
      <span className="block text-[13px] font-semibold tabular-nums">{c.state === 'signed' ? fmtDay(c.cert?.signed_on) : c.planned ? fmtDay(c.planned) : <span className="font-normal text-muted">{tx('no day')}</span>}</span>
      <span className="block text-[11px]">{c.state === 'blocked' ? tx('{n} open items', { n: c.n }) : STATE_NAME[c.state]}</span>
    </Link>);
}
/** What stands before a signature, each word a door to where it is worked off. */
export const Blocks = ({ c, max = 3 }: { c: Cell; max?: number }) => (
  <span className="flex flex-wrap items-center gap-1.5">{c.blocks.slice(0, max).map((b) => <Link key={b.w} href={blockHref(b, c.sys)} className="chip hover:border-gold hover:text-gold">{blockText(b)}</Link>)}
    {c.blocks.length > max && <span className="text-[12px] text-muted">{tx('and {n} more', { n: c.blocks.length - max })}</span>}
    {!c.blocks.length && <Pill tone={STATE_TONE[c.state]}>{STATE_NAME[c.state]}</Pill>}</span>
);
export const DayLeft = ({ day, today }: { day: string | null; today: string }) => day ? <span className="flex flex-wrap items-center gap-2 whitespace-nowrap">{fmtDay(day)}<Left days={dayDiff(today, day)} /></span> : <span className="text-muted">{tx('no day')}</span>;
