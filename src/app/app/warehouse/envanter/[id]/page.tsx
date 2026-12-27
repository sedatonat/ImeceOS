import { tx } from '@/lib/tx';
import ReserveFields from '../../ReserveFields';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { Pill } from '@/components/ui';
import DocExtras from '@/components/DocExtras';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { updateInventory, linkInventory, splitInventoryItem } from '../../actions';
import { numberInput } from '@/lib/number';
import { DOC } from '../../meta';

/** Inventory item: edit (quantity locked after receipt), attach/detach to a PO line, documents, movement history. */
export default async function InvItem(props: { params: Promise<{ id: string }>; searchParams: Promise<{ ara?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase } = await requireActive();
  const { data: it } = await supabase.from('inventory_items_r').select('*, po(id, number, vendors(name)), po_lines(item_no, description)').eq('id', params.id).maybeSingle();
  if (!it) notFound();
  const [{ data: sum }, { data: mv }, { data: cand }] = await Promise.all([
    supabase.from('inventory_summary').select('*').eq('id', it.id).single(),
    supabase.from('stock_moves').select('qty, created_at, stock_docs(id, number, doc_type), warehouses(code), locations(code)').eq('inventory_item_id', it.id).order('created_at'),
    !it.po_line_id && searchParams.ara ? supabase.from('v_po_lines').select('id, po_number, item_no, description, qty, unit').ilike('description', `%${searchParams.ara}%`).order('po_number', { ascending: false }).order('item_no').limit(30) : Promise.resolve({ data: null }),
  ]);
  const locked = Number(sum?.received ?? 0) > 0;
  return (
    <div>
      <PageHead title={it.description} back={{ href: '/app/warehouse/envanter', label: tx('Inventory') }} status={<Pill tone={Number(sum?.in_stock ?? 0) > 0 ? 'ok' : 'muted'}>{Number(sum?.in_stock ?? 0) > 0 ? tx('In stock') : tx('Out of stock')}</Pill>}
        meta={<><span className="code text-ink">{it.inv_no}</span><span className="tabular-nums">{tx('In stock (warehouse)')} <b className="text-ink">{fmtNum(sum?.in_stock, 3)}</b> {it.unit}</span>{it.stock_code && <span className="code">{it.stock_code}</span>}</>} />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <form action={updateInventory} className="card grid gap-2 p-4 text-sm sm:grid-cols-3 lg:col-span-2"><input type="hidden" name="id" value={it.id} />
          <div><label className="label">{tx('Weight coefficient')}</label><input name="weight_coef" defaultValue={numberInput(it.weight_coef)} className="input" /></div>
          <ReserveFields supabase={supabase} it={it} locked={locked} />
          <button className="btn-gold sm:w-32">{tx('Save')}</button>
        </form>
        <section className="card space-y-2 p-4 text-sm">
          <p className="kicker">{tx('Linked PO line')}</p>
          {it.po_line_id ? (<>
            <p><Link href={`/app/orders/${it.po?.id}`} className="font-mono text-gold">{it.po?.number}</Link> #{fmtNum(it.po_lines?.item_no)} · {it.po_lines?.description}</p>
            <p className="text-muted">{tx('Vendor')}: {it.po?.vendors?.name}</p>
            <form action={linkInventory}><input type="hidden" name="id" value={it.id} /><button className="text-[12px] text-danger">{tx('Detach from PO line')}</button></form>
          </>) : (<>
            <p className="text-muted">{tx('This inventory item is not linked to a PO line.')}</p>
            <form><input name="ara" defaultValue={searchParams.ara} placeholder={tx('Search PO lines')} className="input" /></form>
            {(cand ?? []).map((c: any) => <form key={c.id} action={linkInventory} className="flex items-center gap-2"><input type="hidden" name="id" value={it.id} /><input type="hidden" name="po_line_id" value={c.id} /><span className="flex-1 text-[12px]">{c.po_number} #{fmtNum(c.item_no)} {c.description}</span><button className="text-[12px] text-gold">{tx('Attach')}</button></form>)}
            <p className="text-[11px] text-warn">{tx('When attached, the vendor comes from the PO.')}</p>
          </>)}
          {Number(it.qty) > 0 && <form action={splitInventoryItem} className="space-y-1.5 border-t border-border/60 pt-3"><input type="hidden" name="id" value={it.id} />
            <p className="kicker">{tx('Split this item')}</p>
            <div className="flex gap-2"><input name="qty" required inputMode="decimal" aria-label={tx('Quantity to split off')} placeholder={tx('Quantity to split off')} className="input" /><button className="btn-ghost shrink-0">{tx('Split')}</button></div>
            <p className="text-[11px] text-muted">{tx('The part becomes an item of its own, for example when it stands at another place.')}</p></form>}
        </section>
        <section className="card overflow-x-auto p-4 lg:col-span-3">
          <p className="kicker">{tx('Movements (stock card)')}</p>
          <table className="tbl mt-2"><thead><tr><th>{tx('Date')}</th><th>{tx('Document')}</th><th>{tx('Type')}</th><th>{tx('Warehouse / location')}</th><th className="text-end">{tx('Qty.')}</th></tr></thead>
            <tbody>{(mv ?? []).map((m: any, i: number) => <tr key={i}><td>{fmtDate(m.created_at)}</td><td><Link href={`/app/warehouse/${m.stock_docs?.id}`} className="font-mono text-gold">{m.stock_docs?.number}</Link></td><td>{DOC[m.stock_docs?.doc_type]?.label ?? m.stock_docs?.doc_type}</td><td>{m.warehouses?.code} {m.locations?.code ?? ''}</td><td className={`text-end ${Number(m.qty) < 0 ? 'text-danger' : 'text-ok'}`}>{fmtNum(m.qty, 3)}</td></tr>)}</tbody></table>
        </section>
      </div>
      <DocExtras supabase={supabase} t={'inv' as any} doc={it} tab="ekler" sp={{}} />
    </div>
  );
}
