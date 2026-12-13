import { numberInput } from '@/lib/number';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtNum } from '@/lib/format';
import { receiveSelected } from '../../actions';

/** "Sevkiyattan al" (SCN'nin envanteri) ya da "Envanterden al"; çoklu seçim → kalem başına form. */
export default async function Receive({ params, searchParams }: { params: { id: string }; searchParams: Record<string, string | string[] | undefined> }) {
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
  const open = (items ?? []).filter((i: any) => (!i.po_id || Number(i.qty) > Number(i.received)) && (!packed.size || packed.has(i.po_line_id)));
  if (sel.length) return (
    <div>
      <PageHead back={{ href: `/app/warehouse/${d.id}`, label: d.number }} title={`Giriş kalemleri · ${d.number}`} kicker={`${open.length} kalem · her biri için alınan miktar ve yer`}><Link href={`/app/warehouse/${d.id}/receive`} className="btn-ghost">← Seçime dön</Link></PageHead>
      <form action={receiveSelected} className="space-y-2 p-4 sm:p-6">
        <input type="hidden" name="doc_id" value={d.id} />
        {open.map((i: any) => (
          <section key={i.id} className="card grid items-end gap-2 p-3 text-sm sm:grid-cols-7">
            <input type="hidden" name="item" value={i.id} />
            <div className="sm:col-span-2"><p className="rounded bg-surface-2 p-2 text-[12px]"><b>Env. {i.inv_no}</b> · {i.description}<br />sipariş {fmtNum(i.qty, 3)} · alınan {fmtNum(i.received, 3)} {i.unit}</p></div>
            <label className="text-[11px] text-muted">Alınan miktar *<input name={'q_' + i.id} defaultValue={i.po_id ? numberInput(Math.round(Math.min(Number(i.qty) - Number(i.received), packed.get(i.po_line_id) ?? Infinity) * 1000) / 1000) : ''} className="input" /></label>
            <label className="text-[11px] text-muted">Lokasyon<select name={'l_' + i.id} className="input"><option value="">—</option>{(locs ?? []).map((l) => <option key={l.id} value={l.id}>{l.code}</option>)}</select></label>
            <label className="text-[11px] text-muted">Seri no<input name={'s_' + i.id} className="input" /></label>
            <label className="text-[11px] text-muted">Bölüm<input name={'b_' + i.id} className="input" /></label>
            <label className="text-[11px] text-muted">Son kullanma<DateField name={'e_' + i.id} className="input" /></label>
          </section>
        ))}
        <button className="btn-gold">Kaydet ve bitir</button>
      </form>
    </div>
  );
  return (
    <div>
      <PageHead back={{ href: `/app/warehouse/${d.id}`, label: d.number }} title={`Giriş kalemi seç · ${d.number}`} kicker={fromShip ? `Sevkiyat ${(d as any).shipments?.scn} ile gelen envanter` : 'Tüm envanter (sevkiyatsız gelen teslimat)'}>
        {d.shipment_id && <Link href={`?kaynak=${fromShip ? 'envanter' : 'sevkiyat'}`} className="btn-ghost">{fromShip ? 'Tüm envanterden seç' : 'Sevkiyattan seç'}</Link>}
        <Link href={`/app/warehouse/${d.id}`} className="btn-ghost">Belgeye dön</Link>
      </PageHead>
      <form method="get" className="p-4 sm:p-6">
        {!fromShip && <div className="mb-2 flex gap-2"><input name="ara" defaultValue={typeof searchParams.ara === 'string' ? searchParams.ara : ''} placeholder="Tanımda ara" className="input max-w-sm" /><input type="hidden" name="kaynak" value="envanter" /><button className="btn-ghost">Ara</button></div>}
        <div className="card overflow-x-auto p-2">
          <table className="tbl"><thead><tr><th>Seç</th><th>Env.</th><th>Tanım</th><th className="text-end">Sipariş</th><th className="text-end">Alınan</th><th className="text-end">Kalan</th></tr></thead>
            <tbody>{open.map((i: any) => <tr key={i.id}><td><input type="checkbox" name="sec" value={i.id} /></td><td className="font-mono">{i.inv_no}</td><td>{i.description}</td><td className="text-end">{fmtNum(i.qty, 3)} {i.unit}</td><td className="text-end">{fmtNum(i.received, 3)}</td><td className="text-end">{fmtNum(Number(i.qty) - Number(i.received), 3)}</td></tr>)}</tbody></table>
          {!open.length && <p className="p-3 text-sm text-muted">Alınacak kalem yok.</p>}
        </div>
        <button className="btn-gold mt-3">Seçilenleri al →</button>
      </form>
    </div>
  );
}
