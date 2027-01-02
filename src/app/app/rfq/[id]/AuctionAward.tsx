import { Check, Trophy } from 'lucide-react';
import { fmtNum } from '@/lib/format';
import { money, unitMoney } from '@/lib/supplier';
import { tx } from '@/lib/tx';
import { awardAuction } from '../auction-actions';

export type Won = { rfq_line_id: string; vendor_id: string; auction_id: string; number: string; qty: number };
type Line = { id: string; item_no: number; description: string; qty: number; unit: string };

/** The award step after an auction: the result binds, so one button writes the award and the reason for every firm. */
export default function AuctionAward({ rfq, won, lines, name, awards, price }: {
  rfq: string; won: Won[]; lines: Line[]; name: (vendor: string) => string; awards: { rfq_line_id: string; vendor_id: string }[]; price: (line: string, vendor: string) => { unit_price: number | null; currency: string | null } | undefined;
}) {
  // One row for each firm of a line: an item can be shared.
  const rows = lines.flatMap((l) => won.filter((w) => w.rfq_line_id === l.id).map((w) => ({ l, v: w.vendor_id, qty: Number(w.qty) }))), done = rows.every((r) => awards.some((a) => a.rfq_line_id === r.l.id && a.vendor_id === r.v));
  const sum = (v: string) => { const own = rows.filter((r) => r.v === v); return { n: own.length, m: money(own.reduce((t, r) => t + r.qty * Number(price(r.l.id, v)?.unit_price ?? 0), 0), price(own[0].l.id, v)?.currency) }; };
  return (
    <section className="card overflow-hidden">
      <div className="ink flex flex-wrap items-center gap-x-5 gap-y-3 bg-side px-5 py-4 text-ink"><Trophy size={30} aria-hidden className="shrink-0" />
        <div className="min-w-0 flex-1 basis-64"><h2 className="text-[18px]">{tx('The e-auction {no} has decided', { no: [...new Set(won.map((w) => w.number))].join(', ') })}</h2>
          <ul className="text-muted">{[...new Set(rows.map((r) => r.v))].map((v) => { const s = sum(v); return <li key={v}><b className="font-medium text-ink">{name(v)}</b> · {tx('{n} line items', { n: s.n })} · {s.m}</li>; })}</ul></div>
        {done ? <p className="inline-flex items-center gap-1.5"><Check size={16} aria-hidden />{tx('The award is written.')}</p> : <form action={awardAuction}><input type="hidden" name="rfq_id" value={rfq} /><button className="btn-gold min-h-[46px]">{tx('Write the award from this result')}</button></form>}</div>
      <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>#</th><th>{tx('Item description')}</th><th>{tx('Winner')}</th><th className="text-end">{tx('Qty')}</th><th className="text-end">{tx('Unit price')}</th></tr></thead>
        <tbody>{rows.map(({ l, v, qty }) => { const p = price(l.id, v); return <tr key={l.id + v}><td className="font-mono">{fmtNum(l.item_no, 0)}</td><td>{l.description}</td><td>{name(v)}</td><td className="text-end tabular-nums">{fmtNum(qty, 3)} {l.unit}</td><td className="text-end tabular-nums">{unitMoney(p?.unit_price, p?.currency)}</td></tr>; })}</tbody></table></div>
    </section>);
}
