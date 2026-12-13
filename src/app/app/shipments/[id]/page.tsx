import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { Pill, Stepper, type Step } from '@/components/ui';
import Tabs from '@/components/Tabs';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { updateShipment, addPack, removePack, addPackItem, addInspection, addCost, voyageFromShipment } from '../actions';
import DocExtras from '@/components/DocExtras';
import { SH_STATUS, FLAGS } from '../meta';
import CostForm from '../CostForm';

export default async function ShipmentDetail({ params, searchParams }: { params: { id: string }; searchParams: { sekme?: string } }) {
  const { supabase } = await requireActive();
  const { data: s } = await supabase.from('shipments').select('*, po(id, number, cls_inspection, cls_sds), vendors(name), projects(job_no), voyages(id, name), consignments(number)').eq('id', params.id).maybeSingle();
  if (!s) notFound();
  const tab = searchParams.sekme ?? 'ana';
  const [{ data: packs }, { data: lines }, { data: insp }, { data: costs }, { data: voyages }, { data: cons }, { data: receipts }, { data: alloc }] = await Promise.all([
    supabase.from('packs').select('*, pack_items(id, qty, po_pack_items(item_no, description, unit)), containers(container_no)').eq('shipment_id', s.id).order('pack_no'),
    s.po_id ? supabase.from('po_pack_items').select('id, item_no, description, qty, unit, pack_items(qty)').eq('po_id', s.po_id).order('item_no') : Promise.resolve({ data: [] as any[] }),
    supabase.from('inspections').select('*').eq('shipment_id', s.id).order('forecast_date'),
    supabase.from('logistics_costs').select('*').eq('shipment_id', s.id).eq('level', 'shipment').order('invoice_date'),
    supabase.from('voyages').select('id, name, description').order('created_at', { ascending: false }).limit(100),
    supabase.from('consignments').select('id, number, voyage_id'),
    supabase.from('stock_docs').select('id, number, doc_date').eq('shipment_id', s.id),
    supabase.from('cost_allocations').select('amount, logistics_costs(invoice_no, company, currency, level)').eq('shipment_id', s.id),
  ]);
  const totalWeight = (packs ?? []).reduce((a, p) => a + Number(p.gross_weight ?? 0), 0);
  const totalVol = (packs ?? []).reduce((a, p) => a + Number(p.volume_m3 ?? 0), 0);
  const needInsp = s.po?.cls_inspection && !(insp ?? []).some((i) => i.actual_date || i.waiver_no);
  return (
    <div>
      <PageHead title={s.description} back={{ href: '/app/shipments', label: 'Sevkiyatlar' }}
        status={<><Pill tone={s.status === 'at_site' ? 'ok' : s.status === 'ready' ? 'gold' : 'info'}>{SH_STATUS[s.status] ?? s.status}</Pill>{needInsp && <Pill tone="warn">Muayene bekliyor</Pill>}</>}
        cells={[['Sevkiyat', <span key="n" className="code">{s.scn}</span>], ['Proje', s.projects?.job_no ?? '—'], ['Tedarikçi', s.vendors?.name ?? '—'], ['Sipariş', s.po?.number ?? '—'], ['Durum', SH_STATUS[s.status] ?? s.status]]}
        meta={<><span className="code text-ink">{s.scn}</span><span>{s.projects?.job_no}</span><span>{s.vendors?.name ?? 'Tedarikçi yok'}</span>{s.po && <Link href={`/app/orders/${s.po.id}`} className="text-gold hover:underline">{s.po.number}</Link>}{s.voyages && <Link href={`/app/shipments/voyages/${s.voyages.id}`} className="text-gold hover:underline">{s.voyages.name}</Link>}<span className="tabular-nums">{(packs ?? []).length} paket · {fmtNum(totalWeight, 0)} kg · {fmtNum(totalVol, 1)} m³</span></>}>
        <Link href={`/app/warehouse/new?tur=receipt&sevkiyat=${s.id}`} className="btn-gold">Ambar girişi aç</Link>
      </PageHead>
      <div className="border-b border-border px-4 py-4 sm:px-6"><Stepper steps={[
        { label: 'Paketleme', sub: `${(packs ?? []).length} paket`, state: (packs ?? []).length ? 'done' : 'current' },
        { label: 'Muayene', sub: s.po?.cls_inspection ? ((insp ?? []).some((i) => i.actual_date || i.waiver_no) ? 'yapıldı' : 'bekliyor') : 'gerekmiyor', state: !s.po?.cls_inspection ? 'skip' : needInsp ? 'current' : 'done' },
        ...(['ready', 'on_way', 'at_port', 'at_site'] as const).map((k, i, arr) => ({ label: SH_STATUS[k], state: (arr.indexOf(s.status) > i ? 'done' : arr.indexOf(s.status) === i ? (k === 'at_site' ? 'done' : 'current') : 'todo') as Step['state'] })),
        { label: 'Ambar girişi', sub: (receipts ?? []).length ? (receipts ?? []).map((r) => r.number).join(', ') : undefined, state: (receipts ?? []).length ? 'done' : 'todo' },
      ]} /></div>
      <Tabs base={`/app/shipments/${s.id}`} cur={tab} tabs={[['ana', 'Ana'], ['sefer', 'Sefer'], ['paket', `Paketler ve paket kalemleri (${packs?.length ?? 0})`], ['muayene', 'Muayene / feragat'], ['maliyet', 'Maliyetler'], ['ekler', 'Ekler']]} />
      {needInsp && <p className="mx-4 mt-4 sm:mx-6 rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-sm text-warn">Siparişte muayene sınıflandırması var: sevk öncesi muayene ya da feragat kaydı girilmeli.</p>}

      {tab === 'ana' && (
        <form action={updateShipment} className="card m-4 sm:m-6 grid gap-3 p-5 sm:grid-cols-3">
          <input type="hidden" name="id" value={s.id} />
          <div className="sm:col-span-2"><label className="label">Tanım</label><input name="description" defaultValue={s.description} className="input" /></div>
          <div><label className="label">Durum</label><select name="status" defaultValue={s.status} className="input">{Object.entries(SH_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="label">Teslim şekli</label><input name="incoterms" defaultValue={s.incoterms ?? ''} className="input" /></div>
          <div><label className="label">Alt tedarikçi</label><input name="sub_supplier" defaultValue={s.sub_supplier ?? ''} className="input" /></div>
          <div><label className="label">Gönderici bilgisi</label><input name="shipper_info" defaultValue={s.shipper_info ?? ''} className="input" /></div>
          <div><label className="label">Net kg</label><input name="net_weight" defaultValue={s.net_weight ?? ''} className="input" /></div>
          <div><label className="label">Brüt kg {totalWeight ? <span className="normal-case text-gold">(paketler {fmtNum(totalWeight)})</span> : null}</label><input name="gross_weight" defaultValue={s.gross_weight ?? (totalWeight || '')} className="input" /></div>
          <div><label className="label">Hacim</label><p className="py-2 text-sm">{fmtNum(totalVol, 3)} m³</p></div>
          <div><label className="label">Liman masrafını ödeyen</label><input name="port_charge_payer" defaultValue={s.port_charge_payer ?? ''} className="input" /></div>
          <div><label className="label">İç nakliyeyi ödeyen</label><input name="inland_payer" defaultValue={s.inland_payer ?? ''} className="input" /></div>
          <div><label className="label">Sefer</label><select name="voyage_id" defaultValue={s.voyage_id ?? ''} className="input"><option value="">—</option>{(voyages ?? []).map((v) => <option key={v.id} value={v.id}>{v.name} · {v.description}</option>)}</select></div>
          <div><label className="label">Konşimento</label><select name="consignment_id" defaultValue={s.consignment_id ?? ''} className="input"><option value="">—</option>{(cons ?? []).filter((c) => !s.voyage_id || c.voyage_id === s.voyage_id).map((c) => <option key={c.id} value={c.id}>{c.number}</option>)}</select></div>
          <div className="sm:col-span-2"><label className="label">Not</label><input name="remarks" defaultValue={s.remarks ?? ''} className="input" /></div>
          <div className="flex flex-wrap gap-3 text-[13px] sm:col-span-3">{FLAGS.map(([k, l]) => <label key={k} className="flex items-center gap-1.5"><input type="checkbox" name={k} defaultChecked={!!(s as any)[k]} />{l}</label>)}</div>
          <div className="sm:col-span-3 flex items-center gap-3"><button className="btn-gold">Kaydet</button>
            {receipts?.length ? <span className="text-[12px] text-muted">Ambar girişleri: {receipts.map((r) => <Link key={r.id} href={`/app/warehouse/${r.id}`} className="me-2 font-mono text-gold">{r.number}</Link>)}</span> : null}</div>
        </form>
      )}

      {tab === 'paket' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {(packs ?? []).map((p: any) => (
              <section key={p.id} className="card p-4">
                <div className="flex items-center gap-3"><p className="font-mono text-gold">{p.pack_no}</p><p className="text-[12px] text-muted">{({ package: 'Koli', crate: 'Sandık', pallet: 'Palet', bundle: 'Demet', loose: 'Dökme' } as Record<string, string>)[p.pack_type] ?? p.pack_type} · {fmtNum(p.gross_weight)} kg · {fmtNum(p.length_cm)}×{fmtNum(p.width_cm)}×{fmtNum(p.height_cm)} cm · {fmtNum(p.volume_m3, 3)} m³{p.containers ? ` · ${p.containers.container_no}` : ''}</p>
                  <form action={removePack} className="ms-auto"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="shipment_id" value={s.id} /><button className="text-[12px] text-danger">Sil</button></form></div>
                <ul className="mt-2 text-sm">{p.pack_items.map((i: any) => <li key={i.id} className="flex gap-2"><span className="font-mono text-muted">{fmtNum(i.po_pack_items?.item_no)}</span><span className="flex-1">{i.po_pack_items?.description}</span><span>{fmtNum(i.qty, 3)} {i.po_pack_items?.unit}</span></li>)}</ul>
                {s.po_id && <form action={addPackItem} className="mt-2 flex gap-2"><input type="hidden" name="pack_id" value={p.id} /><input type="hidden" name="shipment_id" value={s.id} />
                  <select name="po_pack_item_id" className="input">{(lines ?? []).map((l: any) => { const left = Number(l.qty) - (l.pack_items ?? []).reduce((a: number, x: any) => a + Number(x.qty), 0); return <option key={l.id} value={l.id} disabled={left <= 0}>{fmtNum(l.item_no)} · {l.description} (kalan {fmtNum(left, 3)})</option>; })}</select>
                  <input name="qty" placeholder="Miktar" className="input !w-28" /><button className="btn-ghost">+</button></form>}
              </section>
            ))}
            {!packs?.length && <p className="text-sm text-muted">Paket yok.</p>}
          </div>
          <section className="card h-fit p-4">
            <p className="kicker">Yeni paket</p>
            <form action={addPack} className="mt-3 grid gap-2"><input type="hidden" name="shipment_id" value={s.id} />
              <input name="pack_no" required placeholder="Paket no" defaultValue={`P-${String((packs?.length ?? 0) + 1).padStart(3, '0')}`} className="input" />
              <select name="pack_type" className="input"><option value="package">Koli</option><option value="crate">Sandık</option><option value="pallet">Palet</option><option value="bundle">Demet</option><option value="loose">Dökme</option></select>
              <input name="gross_weight" placeholder="Brüt kg" className="input" />
              <div className="grid grid-cols-3 gap-1"><input name="length_cm" placeholder="Boy cm" className="input" /><input name="width_cm" placeholder="En cm" className="input" /><input name="height_cm" placeholder="Yük. cm" className="input" /></div>
              <input name="storage_cond" placeholder="Depolama koşulu" className="input" />
              <button className="btn-gold">Ekle</button></form>
          </section>
        </div>
      )}

      {tab === 'ekler' && <DocExtras supabase={supabase} t={'shp' as any} doc={s} tab="ekler" sp={{}} />}
      {tab === 'sefer' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-2">
          <section className="card p-4 text-sm">
            <p className="kicker">Sefer</p>
            {s.voyages ? (<>
              <p className="mt-2"><Link href={`/app/shipments/voyages/${s.voyages.id}`} className="font-mono text-gold">{s.voyages.name}</Link> · konşimento {s.consignments?.number ?? '—'}</p>
              <form action={voyageFromShipment} className="mt-2"><input type="hidden" name="shipment_id" value={s.id} /><input type="hidden" name="detach" value="1" /><button className="text-[12px] text-danger">Sevkiyatı seferden çıkar</button></form>
            </>) : <p className="mt-2 text-muted">Bu sevkiyat bir sefere bağlı değil.</p>}
            {!s.voyages && (
              <form action={voyageFromShipment} className="mt-3 space-y-2"><input type="hidden" name="shipment_id" value={s.id} />
                <p className="kicker">Mevcut sefere bağla</p>
                <select name="voyage_id" className="input">{(voyages ?? []).map((v) => <option key={v.id} value={v.id}>{v.name} · {v.description}</option>)}</select>
                <button className="btn-ghost">Bağla</button></form>
            )}
          </section>
          {!s.voyages && (
            <form action={voyageFromShipment} className="card space-y-2 p-4"><input type="hidden" name="shipment_id" value={s.id} />
              <p className="kicker">Yeni sefer oluştur ve sevkiyatı bağla</p>
              <input name="description" required defaultValue={s.description} className="input" />
              <div className="grid grid-cols-2 gap-2"><input name="origin_country" placeholder="Çıkış ülkesi" className="input" /><input name="origin_city" placeholder="Çıkış şehri" className="input" /><input name="dest_country" placeholder="Varış ülkesi" className="input" /><input name="dest_city" placeholder="Varış şehri" className="input" /></div>
              <textarea name="remarks" placeholder="Not" className="input" />
              <button className="btn-gold">Sefer oluştur ve sevkiyatı bağla</button></form>
          )}
        </div>
      )}
      {tab === 'muayene' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <section className="card p-4 lg:col-span-2">
            <table className="tbl"><thead><tr><th>Tür</th><th>No</th><th>Muayene eden</th><th>Tahmini</th><th>Gerçek</th><th>Rapor</th><th>Sonuç</th><th>Feragat</th></tr></thead>
              <tbody>{(insp ?? []).map((i) => <tr key={i.id}><td>{i.inspection_type}</td><td>{i.inspection_no ?? '—'}</td><td>{[i.inspector, i.location].filter(Boolean).join(' · ') || '—'}</td><td>{fmtDate(i.forecast_date)}</td><td>{fmtDate(i.actual_date)}</td><td>{fmtDate(i.report_date)}</td><td className={i.result === 'failed' ? 'text-danger' : i.result === 'passed' ? 'text-ok' : ''}>{({ pending: 'Bekliyor', passed: 'Geçti', failed: 'Kaldı', waived: 'Feragat' } as any)[i.result ?? 'pending']}</td><td>{i.waiver_no ? `${i.waiver_no} · ${fmtDate(i.waiver_date)}` : '—'}</td></tr>)}</tbody></table>
            {!insp?.length && <p className="mt-3 text-sm text-muted">Kayıt yok.</p>}
          </section>
          <section className="card h-fit p-4"><p className="kicker">Muayene / feragat ekle</p>
            <form action={addInspection} className="mt-3 grid gap-2"><input type="hidden" name="shipment_id" value={s.id} />
              <select name="inspection_type" className="input"><option>Sevk öncesi muayene</option><option>Fabrika kabul testi (FAT)</option><option>Ara muayene</option><option>Saha kabul (SAT)</option><option>Feragat</option></select>
              <input name="inspection_no" placeholder="Muayene no" className="input" />
              <div className="grid grid-cols-2 gap-1"><input name="inspector" placeholder="Muayene eden / kurum" className="input" /><input name="location" placeholder="Yer (fabrika)" className="input" /></div>
              <select name="result" className="input"><option value="pending">Sonuç bekleniyor</option><option value="passed">Geçti · sevke uygun</option><option value="failed">Kaldı · düzeltme gerekli</option><option value="waived">Feragat edildi</option></select>
              <label className="text-[11px] text-muted">Tahmini / gerçek / rapor tarihi</label>
              <div className="grid grid-cols-3 gap-1"><DateField name="forecast_date" className="input" /><DateField name="actual_date" className="input" /><DateField name="report_date" className="input" /></div>
              <div className="grid grid-cols-2 gap-1"><input name="waiver_no" placeholder="Feragat no" className="input" /><DateField name="waiver_date" className="input" /></div>
              <textarea name="remarks" placeholder="Not" className="input" />
              <button className="btn-gold">Ekle</button></form>
          </section>
        </div>
      )}

      {tab === 'maliyet' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <section className="card p-4 lg:col-span-2">
            <p className="kicker">Bu sevkiyata düşen lojistik maliyetleri</p>
            <table className="tbl mt-2"><thead><tr><th>Fatura</th><th>Firma</th><th>Düzey</th><th className="text-end">Pay</th></tr></thead>
              <tbody>{(alloc ?? []).map((a: any, i: number) => <tr key={i}><td>{a.logistics_costs?.invoice_no}</td><td>{a.logistics_costs?.company}</td><td>{a.logistics_costs?.level === 'voyage' ? 'Sefer (dağıtılmış)' : 'Sevkiyat'}</td><td className="text-end">{fmtNum(a.amount)} {a.logistics_costs?.currency}</td></tr>)}</tbody></table>
            {!alloc?.length && <p className="mt-3 text-sm text-muted">Maliyet yok.</p>}
            <p className="mt-3 text-[12px] text-muted">Sevkiyat düzeyi faturalar: {(costs ?? []).length}</p>
          </section>
          <section className="card h-fit p-4"><p className="kicker">Sevkiyat maliyeti ekle</p>
            <CostForm level="shipment" hidden={{ shipment_id: s.id }} action={addCost} /></section>
        </div>
      )}
    </div>
  );
}

