import Link from 'next/link';
import { kindOf } from '@/lib/auction';
import { agenda, auctionHref, auctionState, awaitsAward, type AuctionFact } from '@/lib/auction-links';
import { istDay } from '@/lib/day';
import { fmtDay, fmtTime } from '@/lib/format';
import { tx } from '@/lib/tx';
import { Pill } from './ui';

/** Auctions that need eyes: the running ones, the next to start, results without an award, plans that wait for a permission. */
export default function AuctionAgenda({ list, today, max = 6 }: { list: AuctionFact[]; today: string; max?: number }) {
  const rows = agenda(list), part = (some: AuctionFact[]) => (
    <ul className="divide-y divide-border/70">{some.map((a) => {
      const s = auctionState(a, today), soon = a.phase === 'soon' || a.phase === 'waiting', done = a.phase === 'ended', day = istDay(done ? a.ended_at : a.starts_at);
      return (
        <li key={a.id}><Link href={auctionHref(a, awaitsAward(a) ? 'odul' : 'ihale')} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 transition hover:bg-surface-2/50">
          <span className="w-[68px] shrink-0 sm:w-[76px]">{!soon && !done ? <b className="text-[14px] text-gold">{tx('Now')}</b> : <><b className="block text-[14px] tabular-nums">{done ? fmtDay(a.ended_at) : a.starts_at ? fmtTime(a.starts_at) : '—'}</b>{!done && <span className="block text-[12px] tabular-nums text-muted">{day === today ? tx('Today') : fmtDay(a.starts_at)}</span>}</>}</span>
          <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{a.title}</span><span className="block truncate text-[12px] text-muted">{[a.number, kindOf(a.kind).name, a.manager_name].filter(Boolean).join(' · ')}</span></span>
          <span className="flex shrink-0 flex-col items-end gap-1 max-sm:w-full max-sm:flex-row max-sm:items-center max-sm:gap-3 max-sm:ps-[80px]"><Pill tone={s.tone}>{soon && a.phase === 'soon' ? tx('On the calendar') : s.text}</Pill><span className="text-[12px] text-muted">{soon ? tx('{n} of {m} firms ready', { n: a.accepted, m: a.firms }) : tx('{n} firms gave a bid', { n: a.bidding })}</span></span>
        </Link></li>);
    })}</ul>
  );
  return <>{part(rows.slice(0, max))}{rows.length > max && <details className="border-t border-border/70"><summary className="cursor-pointer px-4 py-2.5 text-[13px] text-muted hover:text-ink">{tx('+{n} more', { n: rows.length - max })}</summary><div className="border-t border-border/70">{part(rows.slice(max))}</div></details>}</>;
}
