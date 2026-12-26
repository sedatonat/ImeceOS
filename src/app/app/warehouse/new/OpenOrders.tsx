import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Search } from 'lucide-react';
import { tx } from '@/lib/tx';

type Order = { id: string; number: string; title: string | null; vendor: string | null; items: number };

/** Goods that came for an order are received on the order's own page, where everything that is open stands filled in. */
export default async function OpenOrders({ supabase, q }: { supabase: SupabaseClient; q?: string }) {
  const { data } = await supabase.rpc('wh_open_orders', { p_text: q ?? null, p_limit: 6 });
  const list = (data ?? []) as Order[];
  if (!list.length && !q) return null;
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-border/70 px-4 py-3">
        <div className="me-auto"><h2 className="font-semibold">{tx('Did it come for an order?')}</h2><p className="text-[12px] text-muted">{tx('Choose the order: its items and open quantities stand filled in.')}</p></div>
        <form className="flex items-center gap-2 max-sm:w-full" data-nodraft><input type="hidden" name="tur" value="receipt" />
          <span className="flex flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5"><Search size={15} className="shrink-0 text-muted" /><input name="q" defaultValue={q} aria-label={tx('Search order no., supplier or material')} placeholder={tx('Order no., supplier or material')} className="w-full bg-transparent py-1.5 text-[13px] outline-none sm:w-60" /></span>
          <button className="btn-ghost">{tx('Find')}</button></form>
      </div>
      {list.length ? <ul className="divide-y divide-border/60">{list.map((o) => (
        <li key={o.id}><Link href={`/app/orders/${o.id}/arrived`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2.5 text-[13px] hover:bg-surface-2/60">
          <span className="min-w-0"><b className="block truncate font-medium">{o.vendor ?? '—'}</b><span className="block truncate text-[12px] text-muted">{o.number}{o.title ? ` · ${o.title}` : ''}</span></span>
          <span className="whitespace-nowrap text-[12px] text-muted">{o.items === 1 ? tx('1 item open') : tx('{n} items open', { n: o.items })} →</span></Link></li>))}</ul>
        : <p className="px-4 py-3 text-[13px] text-muted">{tx('No open order fits these words.')}</p>}
    </section>
  );
}
