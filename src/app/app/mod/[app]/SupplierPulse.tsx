import Link from 'next/link';
import { Gavel } from 'lucide-react';
import AuctionAgenda from '@/components/AuctionAgenda';
import { Empty, More, Section } from '@/components/ui';
import { agenda } from '@/lib/auction-links';
import { loadAuctions, loadRfqWork } from '@/lib/auction-links-server';
import { istDay, todayIst } from '@/lib/day';
import { fmtNum, pctText } from '@/lib/format';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

/** How many firms were asked, came in and gave a price in the open RFQs, and the auctions of these days. */
export default async function SupplierPulse() {
  const { supabase } = await requireActive(), today = todayIst();
  const [work, auctions] = await Promise.all([loadRfqWork(supabase), loadAuctions(supabase, 60)]);
  const open = work.filter((w) => w.status === 'open'), sum = (f: (w: (typeof work)[number]) => number) => open.reduce((t, w) => t + f(w), 0), asked = sum((w) => w.asked), rows = agenda(auctions), now = rows.filter((a) => istDay(a.starts_at) === today).length;
  const bars: [string, number][] = [[tx('Firms asked'), asked], [tx('Firms that came in'), sum((w) => w.inside)], [tx('Firms with a price'), sum((w) => w.quoted)]];
  const todo = work.flatMap((w) => [...(w.unread ? [{ id: `m${w.rfq_id}`, href: `/app/rfq/${w.rfq_id}?sekme=iletisim`, text: tx('{n} unread messages of firms', { n: w.unread }), title: w.title, n: 1e6 + w.unread }] : []), ...(w.silent && w.status === 'open' ? [{ id: `s${w.rfq_id}`, href: `/app/rfq/${w.rfq_id}?sekme=teklifci`, text: tx('{n} firms have not answered yet', { n: w.silent }), title: w.title, n: w.silent }] : [])]).sort((a, b) => b.n - a.n).slice(0, 3);
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
      <Section title={tx('Firms in the open RFQs')} sub={tx('{n} open RFQs', { n: open.length })} action={<More href="/app/rfq?f_status=open" />} pad={false}>
        {!asked ? <Empty compact title={tx('No firm was asked yet')} text={tx('Firms are invited with one button inside an RFQ.')} /> : <>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2.5 px-4 py-3.5 text-[13px]">{bars.map(([l, n], i) => <div key={l} className="contents"><dt className="text-muted">{l}</dt><dd aria-hidden className="track h-2.5 overflow-hidden rounded-full"><span className={`block h-full rounded-full ${i === 2 ? 'bg-gold' : 'bg-ink'}`} style={{ width: `${(n / asked) * 100}%`, opacity: i === 1 ? 0.55 : 1 }} /></dd><dd className="text-end tabular-nums"><b className="text-[15px]">{fmtNum(n, 0)}</b>{i > 0 && <span className="ms-1.5 text-[12px] text-muted">{pctText(fmtNum((n / asked) * 100, 0))}</span>}</dd></div>)}</dl>
          {todo.length > 0 && <ul className="divide-y divide-border/70 border-t border-border/70">{todo.map((t) => <li key={t.id}><Link href={t.href} className="block px-4 py-2.5 text-[13px] transition hover:bg-surface-2/50"><span className="block font-medium">{t.text}</span><span className="block truncate text-[12px] text-muted">{t.title}</span></Link></li>)}</ul>}
        </>}
      </Section>
      <Section title={tx('E-auctions')} sub={now ? tx('{n} today', { n: now }) : tx('None today')} action={<More href="/app/rfq" />} pad={false}>
        {rows.length ? <AuctionAgenda list={auctions} today={today} max={5} /> : <Empty compact icon={Gavel} title={tx('No auction is planned')} text={tx('An open RFQ goes on as an auction from its tab "E-auction".')} />}
      </Section>
    </div>
  );
}
