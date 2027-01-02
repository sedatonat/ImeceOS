import { Check, Trophy } from 'lucide-react';
import { fmtNum } from '@/lib/format';
import { money } from '@/lib/supplier';
import { tx } from '@/lib/tx';
import { awardAuction } from '../auction-actions';

export type Won = { rfq_line_id: string; vendor_id: string; auction_id: string; number: string };
type Line = { id: string; item_no: number; description: string; qty: number; unit: string };

/** The award step after an auction: the result binds, so one button writes the award and the reason for every firm. */
export default function AuctionAward({ rfq, won, lines, name, awards, price }: {
  rfq: string; won: Won[]; lines: Line[]; name: (vendor: string) => string; awards: { rfq_line_id: string; vendor_id: string }[]; price: (line: string, vendor: string) => { unit_price: number | null; currency: string | null } | undefined;
}) {
  const by = new Map(won.map((w) => [w.rfq_line_id, w.vendor_id])), rows = lines.filter((l) => by.has(l.id)), done = rows.every((l) => awards.some((a) => a.rfq_line_id === l.id && a.vendor_id === by.get(l.id)));
  const sum = (v: string) => { const own = rows.filter((l) => by.get(l.id) === v); return { n: own.length, m: money(own.reduce((t, l) => t + Number(l.qty) * Number(price(l.id, v)?.unit_price ?? 0), 0), price(own[0].id, v)?.currency) }; };
  return (
    <section className="card overflow-hidden">
      <div className="ink flex flex-wrap items-center gap-x-5 gap-y-3 bg-side px-5 py-4 text-ink"><Trophy size={30} aria-hidden className="shrink-0" />
        <div className="min-w-0 flex-1 basis-64"><h2 className="text-[18px]">{tx('The e-auction {no} has decided', { no: [...new Set(won.map((w) => w.number))].join(', ') })}</h2>
          <ul className="text-muted">{[...new Set(by.values())].map((v) => { const s = sum(v); return <li key={v}><b className="font-medium text-ink">{name(v)}</b> · {tx('{n} line items', { n: s.n })} · {s.m}</li>; })}</ul></div>
        {done ? <p className="inline-flex items-center gap-1.5"><Check size={16} aria-hidden />{tx('The award is written.')}</p> : <form action={awardAuction}><input type="hidden" name="rfq_id" value={rfq} /><button className="btn-gold min-h-[46px]">{tx('Write the award from this result')}</button></form>}</div>
      <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>#</th><th>{tx('Item description')}</th><th>{tx('Winner')}</th><th className="text-end">{tx('Qty')}</th><th className="text-end">{tx('Unit price')}</th></tr></thead>
        <tbody>{rows.map((l) => { const v = by.get(l.id)!, p = price(l.id, v); return <tr key={l.id}><td className="font-mono">{fmtNum(l.item_no)}</td><td>{l.description}</td><td>{name(v)}</td><td className="text-end tabular-nums">{fmtNum(l.qty, 3)} {l.unit}</td><td className="text-end tabular-nums">{money(p?.unit_price, p?.currency)}</td></tr>; })}</tbody></table></div>
    </section>);
}
