import Link from 'next/link';
import { Empty, Pill, type Tone } from '@/components/ui';
import { dayDiff } from '@/lib/claims';
import { fmtDay, fmtMoney } from '@/lib/format';
import { tx } from '@/lib/tx';

export { short, sums } from '../property/parts';
export const money = (v: number | null | undefined, cur: string) => `${fmtMoney(v ?? 0)} ${cur}`;
export const NoSight = () => <div className="card"><Empty title={tx('Limits and loans are not shown to you')} text={tx('That needs the permission “Financing: see limits, loans and letters of credit”.')} action={<Link href="/app" className="btn-ghost">{tx('Home')}</Link>} /></div>;
/** A day with how far away it is; red once it has passed. */
export function Until({ on, today, soon = 14 }: { on: string | null | undefined; today: string; soon?: number }) {
  if (!on) return <span className="text-muted">—</span>;
  const n = dayDiff(today, on), tone: Tone = n < 0 ? 'danger' : n <= soon ? 'warn' : 'muted';
  return <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1"><span className="tabular-nums">{fmtDay(on)}</span><Pill tone={tone}>{n < 0 ? tx('{n} days late', { n: -n }) : n === 0 ? tx('today') : tx('in {n} days', { n })}</Pill></span>;
}
