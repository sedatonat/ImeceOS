import { Pill } from '@/components/ui';
import { dayDiff } from '@/lib/claims';
import { fmtDay } from '@/lib/format';
import type { Vow, VowState } from '@/lib/land';
import { tx } from '@/lib/tx';

/** Is a promise kept, near or forgotten? One without a day holds all the time. */
export function VowPill({ s, v, today }: { s: VowState; v: Pick<Vow, 'due_on' | 'done_on'>; today: string }) {
  if (s === 'done') return <Pill tone="ok">{tx('kept on {d}', { d: fmtDay(v.done_on) })}</Pill>;
  if (s === 'always') return <Pill tone="info">{tx('holds all the time')}</Pill>;
  const n = dayDiff(today, v.due_on!);
  return <Pill tone={s === 'late' ? 'danger' : s === 'soon' ? 'warn' : 'muted'}>{n < 0 ? tx('{n} days late', { n: -n }) : n === 0 ? tx('Today') : tx('{n} days left', { n })}</Pill>;
}
