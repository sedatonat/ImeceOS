import { tx } from '@/lib/tx';
import { numberInput } from '@/lib/number';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtNum } from '@/lib/format';
import { receiveSelected } from '../../actions';

/** "Take from shipment" (the SCN's inventory) or "Take from inventory"; multi-select → one form per item. */
export default async function Receive(props: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase } = await requireActive();
  const { data: d } = await supabase.from('stock_docs').select('id, number, warehouse_id, shipment_id, shipments(scn, po_id)').eq('id', params.id).maybeSingle();
  if (!d) notFound();
  const sel = ([] as string[]).concat(searchParams.sec ?? []);
  const fromShip = searchParams.kaynak !== 'envanter' && d.shipment_id;
  let q = supabase.from('inventory_summary').select('*').order('inv_no').limit(1000);
  if (sel.length) q = q.in('id', sel);
  else if (fromShip && (d as any).shipments?.po_id) q = q.eq('po_id', (d as any).shipments.po_id);
  if (!sel.length && typeof searchParams.ara === 'string' && searchParams.ara) q = q.ilike('description', `%${searchParams.ara}%`);
  const [{ data: items }, { data: locs }] = await Promise.all([q, supabase.from('locations').select('id, code').eq('warehouse_id', d.warehouse_id).order('code')]);
  // Offer what was packed on this shipment, not every line of the order.
  const packed = new Map<string, number>();
  if (fromShip) {
    const { data: pk } = await supabase.from('packs').select('pack_items(po_line_id, qty)').eq('shipment_id', d.shipment_id);
    for (const x of (pk ?? []).flatMap((p: any) => p.pack_items ?? [])) if (x.po_line_id) packed.set(x.po_line_id, (packed.get(x.po_line_id) ?? 0) + Number(x.qty));
  }
  // Material accepted from another project is already in (0110).
  const { data: moved } = await supabase.from('inventory_items_r').select('id').not('from_transfer_id', 'is', null);
  const inAlready = new Set((moved ?? []).map((x: any) => x.id));
  const open = (items ?? []).filter((i: any) => !inAlready.has(i.id) && (!i.po_id || Number(i.qty) > Number(i.received)) && (!packed.size || packed.has(i.po_line_id)));
  if (sel.length) return (
    <div>
      <PageHead back={{ href: `/app/warehouse/${d.id}`, label: d.number }} title={`${tx('Receipt items')} · ${d.number}`} kicker={tx('{n} items · received quantity and place for each', { n: open.length })}><Link href={`/app/warehouse/${d.id}/receive`} className="btn-ghost">← {tx('Back to selection')}</Link></PageHead>
      <form action={receiveSelected} className="space-y-2 p-4 sm:p-6">
        <input type="hidden" name="doc_id" value={d.id} />
        {open.map((i: any) => (
          <section key={i.id} className="card grid items-end gap-2 p-3 text-sm sm:grid-cols-4 xl:grid-cols-8">
            <input type="hidden" name="item" value={i.id} />
            <div className="sm:col-span-2"><p className="rounded bg-surface-2 p-2 text-[12px]"><b>{tx('Inv.')} {i.inv_no}</b> · {i.description}<br />{tx('ordered')} {fmtNum(i.qty, 3)} · {tx('received')} {fmtNum(i.received, 3)} {i.unit}</p></div>
            <label className="text-[11px] text-muted">{tx('Received quantity *')}<input name={'q_' + i.id} defaultValue={i.po_id ? numberInput(Math.round(Math.min(Number(i.qty) - Number(i.received), packed.get(i.po_line_id) ?? Infinity) * 1000) / 1000) : ''} className="input" /></label>
            <label className="text-[11px] text-muted">{tx('Location')}<select name={'l_' + i.id} className="input"><option value="">—</option>{(locs ?? []).map((l) => <option key={l.id} value={l.id}>{l.code}</option>)}</select></label>
            <label className="text-[11px] text-muted">{tx('Serial no.')}<input name={'s_' + i.id} className="input" /></label>
            <label className="text-[11px] text-muted">{tx('Section')}<input name={'b_' + i.id} className="input" /></label>
            <label className="text-[11px] text-muted">{tx('Lot #')}<input name={'n_' + i.id} className="input" /></label>
            <label className="text-[11px] text-muted">{tx('Use-by date')}<DateField name={'e_' + i.id} className="input" /></label>
          </section>
        ))}
        <button className="btn-gold">{tx('Save and finish')}</button>
      </form>
    </div>
  );
  return (
    <div>
      <PageHead back={{ href: `/app/warehouse/${d.id}`, label: d.number }} title={`${tx('Select receipt items')} · ${d.number}`} kicker={fromShip ? tx('Inventory arriving with shipment {scn}', { scn: (d as any).shipments?.scn }) : tx('All inventory (delivery without a shipment)')}>
        {d.shipment_id && <Link href={`?kaynak=${fromShip ? 'envanter' : 'sevkiyat'}`} className="btn-ghost">{fromShip ? tx('Select from all inventory') : tx('Select from shipment')}</Link>}
        <Link href={`/app/warehouse/${d.id}`} className="btn-ghost">{tx('Back to document')}</Link>
      </PageHead>
      <form method="get" className="p-4 sm:p-6">
        {!fromShip && <div className="mb-2 flex gap-2"><input name="ara" defaultValue={typeof searchParams.ara === 'string' ? searchParams.ara : ''} placeholder={tx('Search descriptions')} className="input max-w-sm" /><input type="hidden" name="kaynak" value="envanter" /><button className="btn-ghost">{tx('Search')}</button></div>}
        <div className="card overflow-x-auto p-2">
          <table className="tbl"><thead><tr><th>{tx('Select')}</th><th>{tx('Inv.')}</th><th>{tx('Item name')}</th><th className="text-end">{tx('Order')}</th><th className="text-end">{tx('Qty received')}</th><th className="text-end">{tx('Remaining')}</th></tr></thead>
            <tbody>{open.map((i: any) => <tr key={i.id}><td><input type="checkbox" name="sec" value={i.id} /></td><td className="font-mono">{i.inv_no}</td><td>{i.description}</td><td className="text-end">{fmtNum(i.qty, 3)} {i.unit}</td><td className="text-end">{fmtNum(i.received, 3)}</td><td className="text-end">{fmtNum(Number(i.qty) - Number(i.received), 3)}</td></tr>)}</tbody></table>
          {!open.length && <p className="p-3 text-sm text-muted">{tx('No items to receive.')}</p>}
        </div>
        <button className="btn-gold mt-3">{tx('Take selected')} →</button>
      </form>
    </div>
  );
}
