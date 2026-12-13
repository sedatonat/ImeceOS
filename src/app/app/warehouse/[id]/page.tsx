import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { StatusPill, StatusMark } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { DOC } from '../meta';
import { addMove, removeMove, issueReceipt, decideReceipt, setGateTimes } from '../actions';
import { withOk } from '@/lib/fail';

async function addMoveOk(f: FormData) { 'use server'; await withOk(() => addMove(f), 'Satır eklendi.'); }
async function removeMoveOk(f: FormData) { 'use server'; await withOk(() => removeMove(f), 'Satır silindi.'); }
async function issueOk(f: FormData) { 'use server'; await withOk(() => issueReceipt(f), 'Malzeme kabul raporu onaya gönderildi.'); }
async function decideOk(f: FormData) { 'use server'; await withOk(() => decideReceipt(f), f.get('decision') === 'approved' ? 'Onaylandı.' : 'Reddedildi.'); }
async function gateOk(f: FormData) { 'use server'; await withOk(() => setGateTimes(f), 'Kapı saatleri kaydedildi.'); }
import { roleLabel } from '@/lib/approval';
import { uploadAttachment, removeAttachment } from '@/app/app/document/actions';
import { fmtDateTime } from '@/lib/format';

export default async function StockDoc({ params }: { params: { id: string } }) {
  const { supabase } = await requireActive();
  const { data: d } = await supabase.from('stock_docs').select('*, w:warehouses!stock_docs_warehouse_id_fkey(code, name), tw:warehouses!stock_docs_to_warehouse_id_fkey(code, name), projects(job_no), vendors(name), shipments(scn)').eq('id', params.id).maybeSingle();
  if (!d) notFound();
  const m = DOC[d.doc_type];
  const [{ data: moves }, { data: locs }, { data: items }, { data: stock }, { data: outs }] = await Promise.all([
    supabase.from('stock_moves').select('*, inventory_items(inv_no, description, unit), locations(code), warehouses(code)').eq('doc_id', d.id).order('created_at'),
    supabase.from('locations').select('id, code').eq('warehouse_id', d.warehouse_id).order('code'),
    d.doc_type === 'receipt'
      ? supabase.from('inventory_summary').select('id, inv_no, description, qty, received, unit').order('inv_no', { ascending: false }).limit(500)
      : Promise.resolve({ data: null }),
    d.doc_type !== 'receipt' && d.doc_type !== 'return'
      ? supabase.from('stock_balance').select('inventory_item_id, qty, inventory_items(inv_no, description, unit)').eq('warehouse_id', d.warehouse_id).gt('qty', 0)
      : Promise.resolve({ data: null }),
    d.doc_type === 'return'
      ? supabase.from('stock_moves').select('id, qty, inventory_item_id, inventory_items(inv_no, description), stock_docs!inner(number, doc_type)').in('stock_docs.doc_type', ['withdrawal', 'debit']).eq('warehouse_id', d.warehouse_id).lt('qty', 0).order('created_at', { ascending: false }).limit(300)
      : Promise.resolve({ data: null }),
  ]);
  const { data: appr } = await supabase.from('stock_doc_approvals').select('*').eq('doc_id', d.id).order('step');
  const { data: files } = await supabase.from('attachments').select('*').eq('doc_type', 'stock_doc').eq('doc_id', d.id).order('created_at', { ascending: false });
  const SD_CATS: [string, string][] = [['delivery_photo', 'Teslim fotoğrafı (kalıcı malzemede zorunlu)'], ['delivery_note', 'İrsaliye / fatura kopyası'], ['signed', 'İmzalı belge taraması'], ['general', 'Diğer']];
  const nextA = (appr ?? []).find((a) => a.decision === 'waiting');
  const locked = d.doc_type === 'receipt' && d.status !== 'draft';
  const shown = (moves ?? []).filter((x: any) => d.doc_type !== 'transfer' || Number(x.qty) < 0);
  const F = (l: string, v: any) => (v ? <div><p className="text-muted">{l}</p><p>{v}</p></div> : null);
  return (
    <div>
      <PageHead title={`${m.label} · ${d.number}`} back={{ href: '/app/warehouse/belgeler', label: 'Ambar belgeleri' }}
        status={<StatusMark s={d.status} label={({ draft: 'Taslak', waiting: 'MRR onayında', approved: 'Onaylı', declined: 'Reddedildi' } as any)[d.status] ?? d.status} />}
        meta={<><span className="code text-ink">{d.number}</span><span>{d.w?.code}{d.tw ? <> <span className="text-muted">→</span> {d.tw.code}</> : ''}</span><span>{fmtDate(d.doc_date)}</span></>}>
        <a href={`/api/print/warehouse/${d.id}`} target="_blank" className="btn-ghost">Yazdır</a>
        <a href={`/api/label/warehouse/${d.id}`} target="_blank" className="btn-ghost">QR etiketleri</a>
        {d.doc_type === 'transfer' && <a href={`/api/label/palet/${d.id}`} target="_blank" className="btn-gold">Palet etiketleri ({d.pallets ?? 1})</a>}
        {d.doc_type === 'receipt' && d.status === 'draft' && <Link href={`/app/warehouse/${d.id}/receive`} className="btn-gold">{d.shipment_id ? 'Sevkiyattan / envanterden al' : 'Envanterden al'}</Link>}
        {d.doc_type === 'receipt' && d.status === 'draft' && <form action={issueOk}><input type="hidden" name="id" value={d.id} /><button className="btn-ghost">MRR onayına gönder</button></form>}
        <Link href={`/app/warehouse/belgeler?tur=${d.doc_type}`} className="btn-ghost">Listeye dön</Link>
      </PageHead>
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <section className="card grid grid-cols-2 gap-3 p-4 text-sm sm:grid-cols-4 lg:col-span-3">
          {F('Proje', d.projects?.job_no)}{F('Tedarikçi', d.vendors?.name)}{F('Sevkiyat', d.shipments?.scn)}{F('Fatura', d.invoice_no)}{F('İrsaliye', d.delivery_note_no)}{F('Plaka', d.truck_no)}{F('İş emri', d.work_order)}{F('Ekipman', d.equipment_code)}
          {F('Teslim alan', d.received_by)}{F('Veren', d.issued_by)}{F('Talep eden / zimmetli', d.requested_by)}{F('İade eden', d.returned_by)}{F('Transfer eden', d.transferred_by)}{F('Geriye tarih gerekçesi', d.date_reason)}{F('Not', d.notes)}
        </section>
        {(appr ?? []).length > 0 && (
          <section className="card p-4 text-sm lg:col-span-3">
            <p className="kicker">MRR onay akışı · ambar → sorumlu birim / satınalma → QC · ret belgeyi ambara geri döndürür</p>
            <div className="mt-2 flex flex-wrap gap-3">{(appr ?? []).map((a) => <span key={a.id} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-full ${a.decision === 'approved' ? 'bg-ok' : a.id === nextA?.id ? 'bg-warn' : a.decision === 'waiting' ? 'bg-border' : 'bg-danger'}`} />{roleLabel(a.role_name)}</span>)}</div>
            {nextA && <form action={decideOk} className="mt-2 flex flex-wrap gap-2"><input type="hidden" name="id" value={d.id} /><input name="remarks" placeholder="Not (retde zorunlu)" className="input max-w-md" /><button name="decision" value="approved" className="btn-gold">Onayla</button><button name="decision" value="declined" className="btn-danger">Reddet</button></form>}
          </section>
        )}
        <section className="card overflow-x-auto p-4 lg:col-span-2">
          <p className="kicker">Satırlar</p>
          <table className="tbl mt-2"><thead><tr><th>Env.</th><th>Tanım</th><th>Lokasyon</th><th>Seri / bölüm</th><th className="text-end">Miktar</th><th /></tr></thead>
            <tbody>{shown.map((x: any) => (
              <tr key={x.id}><td className="font-mono">{x.inventory_items?.inv_no}</td><td>{x.inventory_items?.description}</td><td>{x.locations?.code ?? '—'}</td><td className="text-[12px]">{[x.serial_no, x.section, x.expiry_date && 'SKT ' + fmtDate(x.expiry_date)].filter(Boolean).join(' · ') || '—'}</td><td className="text-end">{fmtNum(Math.abs(Number(x.qty)), 3)} {x.inventory_items?.unit}</td>
                <td>{!locked && <form action={removeMoveOk}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="doc_id" value={d.id} /><button className="text-[12px] text-danger">Sil</button></form>}</td></tr>))}</tbody></table>
          {!shown.length && <p className="mt-3 text-sm text-muted">Satır yok.</p>}
        </section>
        {!locked && <section className="card h-fit p-4">
          <p className="kicker">Satır ekle</p>
          <form action={addMoveOk} className="mt-3 grid gap-2">
            <input type="hidden" name="doc_id" value={d.id} />
            {items && <select name="inventory_item_id" required className="input">{items.map((i: any) => <option key={i.id} value={i.id}>{i.inv_no} · {i.description} (alınan {fmtNum(i.received, 3)}/{fmtNum(i.qty, 3)} {i.unit})</option>)}</select>}
            {stock && <select name="inventory_item_id" required className="input">{stock.map((s: any) => <option key={s.inventory_item_id} value={s.inventory_item_id}>{s.inventory_items?.inv_no} · {s.inventory_items?.description} (stok {fmtNum(s.qty, 3)})</option>)}</select>}
            {outs && (<>
              <select name="ref_move_id" required className="input">{outs.map((o: any) => <option key={o.id} value={o.id}>{o.stock_docs?.number} · {o.inventory_items?.description} ({fmtNum(-o.qty, 3)})</option>)}</select>
              <select name="inventory_item_id" required className="input">{Array.from(new Map(outs.map((o: any) => [o.inventory_item_id, o])).values()).map((o: any) => <option key={o.inventory_item_id} value={o.inventory_item_id}>{o.inventory_items?.inv_no} · {o.inventory_items?.description}</option>)}</select>
              <p className="text-[11px] text-muted">İade edilen kalem, seçilen çıkışla aynı olmalı.</p>
            </>)}
            <input name="qty" required placeholder="Miktar" className="input" />
            <select name="location_id" className="input"><option value="">Lokasyon</option>{(locs ?? []).map((l) => <option key={l.id} value={l.id}>{l.code}</option>)}</select>
            <div className="grid grid-cols-2 gap-2"><input name="serial_no" placeholder="Seri no" className="input" /><input name="section" placeholder="Bölüm" className="input" /></div>
            <DateField name="expiry_date" className="input" title="Son kullanma" />
            <button className="btn-gold">+ Ekle</button>
          </form>
          {(stock && !stock.length) && <p className="mt-2 text-[12px] text-warn">Bu ambarda stok yok.</p>}
        </section>}
        {d.doc_type === 'receipt' && (() => { const w = d.gate_arrived_at ? Math.round(((d.gate_entered_at ? Date.parse(d.gate_entered_at) : Date.now()) - Date.parse(d.gate_arrived_at)) / 60000) : null; const free = d.free_minutes ?? 120; return (
          <section className="card p-4 lg:col-span-3">
            <p className="kicker">Kapıda bekleme{w != null ? ` · ${w} dk${d.gate_entered_at ? '' : ' (hâlâ bekliyor)'}${w > free ? ` · ücretsiz süre (${free} dk) aşıldı` : ''}` : ''}</p>
            <form action={gateOk} className="mt-2 flex flex-wrap items-end gap-2 text-[12px]"><input type="hidden" name="id" value={d.id} />
              <label>Kapıya geldi<input type="datetime-local" name="gate_arrived_at" defaultValue={d.gate_arrived_at ? new Date(Date.parse(d.gate_arrived_at) + 3 * 3600e3).toISOString().slice(0, 16) : ''} className="input mt-1" /></label>
              <label>İçeri alındı<input type="datetime-local" name="gate_entered_at" defaultValue={d.gate_entered_at ? new Date(Date.parse(d.gate_entered_at) + 3 * 3600e3).toISOString().slice(0, 16) : ''} className="input mt-1" /></label>
              <label>Ücretsiz bekleme (dk)<input name="free_minutes" defaultValue={d.free_minutes ?? 120} className="input mt-1 !w-24" /></label>
              <label>Plaka<input name="truck_no" defaultValue={d.truck_no ?? ''} className="input mt-1 !w-32" /></label>
              <button className="btn-ghost">Kaydet</button></form>
            <p className="mt-1 text-[11px] text-muted">Taşıyıcı bekleme faturası keserse kanıt bu kayıttır; aşan beklemeler "Araç bekleme" raporunda.</p>
          </section>); })()}
        <section className="card p-4 lg:col-span-3">
          <p className="kicker">Ekler · {files?.length ?? 0}{d.doc_type === 'receipt' ? ' · kalıcı malzemede teslim fotoğrafı olmadan MRR onaya çıkmaz; sarfta irsaliye kopyası yeterli' : ''}</p>
          <div className="mt-2 grid gap-4 md:grid-cols-3">
            <ul className="divide-y divide-border/60 text-sm md:col-span-2">{(files ?? []).map((x: any) => (
              <li key={x.id} className="flex items-center gap-2 py-2"><span className="pill border-border text-[11px]">{SD_CATS.find((c) => c[0] === x.category)?.[1].split(' (')[0] ?? x.category}</span><a href={`/api/file/${x.id}`} className="flex-1 text-gold hover:underline">{x.file_name}</a><span className="text-[11px] text-muted">{fmtDateTime(x.created_at)}</span>
                <form action={removeAttachment}><input type="hidden" name="doc_type" value="stock_doc" /><input type="hidden" name="doc_id" value={d.id} /><input type="hidden" name="id" value={x.id} /><button className="text-[12px] text-danger">Sil</button></form></li>))}
              {!files?.length && <li className="py-2 text-muted">Henüz ek yok.</li>}</ul>
            <form action={uploadAttachment} className="grid gap-2"><input type="hidden" name="doc_type" value="stock_doc" /><input type="hidden" name="doc_id" value={d.id} />
              <select name="category" className="input">{SD_CATS.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select>
              <input type="file" name="file" accept="image/*,application/pdf" capture="environment" required className="text-sm" /><button className="btn-gold">Yükle</button></form>
          </div>
        </section>
      </div>
    </div>
  );
}
