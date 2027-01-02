import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Pill } from '@/components/ui';
import { kindOf } from '@/lib/auction';
import { answerTime, auctionHref, auctionState, quoteRate } from '@/lib/auction-links';
import { loadAuctions, loadInviteFacts } from '@/lib/auction-links-server';
import { todayIst } from '@/lib/day';
import { fmtDay, fmtNum, pctText } from '@/lib/format';
import { tx } from '@/lib/tx';

/** How this firm answers invitations, and what it did in the auctions. */
export default async function Bidding({ supabase, vendor, demo }: { supabase: SupabaseClient; vendor: string; demo: boolean }) {
  const [[f], all] = await Promise.all([loadInviteFacts(supabase, vendor), loadAuctions(supabase, 730, { vendor })]), today = todayIst(), list = all.filter((a) => !['draft', 'waiting', 'cancelled'].includes(a.phase));
  if (!f?.asked && !list.length) return null;
  const rate = quoteRate(f), won = list.filter((a) => a.won && !a.given_up).length, over = list.filter((a) => a.phase === 'ended' && !a.given_up).length;
  const facts: [string, string, string?][] = [
    [tx('Invitations'), fmtNum(f?.asked ?? 0, 0), tx('last 12 months')], [tx('Answered with a price'), rate === null ? '—' : pctText(fmtNum(rate, 0)), f ? tx('{n} quotes', { n: f.quoted }) : undefined],
    [tx('First answer after'), answerTime(f?.hours)], [tx('Auctions won'), over ? `${won} / ${over}` : '—'],
  ];
  return (
    <section className="card p-3">
      <p className="px-1 font-semibold">{tx('Invitations and auctions')}</p>
      <dl className="mt-2 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4">{facts.map(([l, v, s]) => <div key={l} className="bg-surface px-3 py-2.5"><dt className="text-[12px] text-muted">{l}</dt><dd className="text-[18px] font-semibold tabular-nums">{v}</dd>{s && <dd className="text-[12px] text-muted">{s}</dd>}</div>)}</dl>
      {list.length > 0 && <div className="overflow-x-auto"><table className="tbl mt-3"><thead><tr><th>{tx('E-auction')}</th><th>{tx('Title')}</th><th>{tx('Type')}</th><th>{tx('Date')}</th><th className="text-end">{tx('Its place')}</th><th>{tx('Result')}</th></tr></thead>
        <tbody>{list.slice(0, 12).map((a) => { const s = auctionState(a, today), done = a.phase === 'ended' && a.decided && !a.given_up; return (
          <tr key={a.id}><td><Link href={auctionHref(a)} className="code whitespace-nowrap text-gold hover:underline">{a.number}</Link></td><td className="min-w-[160px]">{a.title}</td><td>{kindOf(a.kind).name}</td><td className="whitespace-nowrap tabular-nums">{a.starts_at ? fmtDay(a.starts_at) : '—'}</td><td className="text-end tabular-nums">{a.place ? tx('{n} of {m}', { n: a.place, m: a.firms }) : '—'}</td>
            <td>{done ? <Pill tone={a.won ? 'ok' : 'muted'}>{a.won ? tx('The firm won') : tx('Another firm won')}</Pill> : <Pill tone={s.tone}>{s.text}</Pill>}</td></tr>); })}</tbody></table></div>}
      {demo && <p className="mt-2 px-1 text-[12px] text-muted">{tx('These records are demo data and say nothing about the real firm.')}</p>}
    </section>
  );
}
