import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import Tabs from '@/components/Tabs';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { addConsignment, updateConsignmentDates, saveCustoms, addContainer, attachShipment, addCost, distributeVoyageCost } from '../../actions';
import CostForm from '../../CostForm';
import RouteStrip from '@/components/RouteStrip';

const IMP: [string, string][] = [['submitted_to_site', 'Sahaya teslim edildi'], ['granted_by_government', 'Resmî onay alındı'], ['sds', 'SDS']];
const EXP: [string, string][] = [['waybill', 'Konşimento / CMR'], ['invoice', 'Fatura'], ['packing_list', 'Paket listesi'], ['atr', 'A.TR'], ['co', 'Menşe şahadetnamesi'], ['sds', 'SDS'], ['exporter', 'İhracatçı evrakı'], ['bank', 'Banka evrakı']];

export default async function VoyageDetail({ params, searchParams }: { params: { id: string }; searchParams: { sekme?: string } }) {
  const { supabase } = await requireActive();
  const { data: v } = await supabase.from('voyages').select('*').eq('id', params.id).maybeSingle();
  if (!v) notFound();
  const tab = searchParams.sekme ?? 'konsimento';
  const [{ data: cons }, { data: sh }, { data: free }, { data: cont }, { data: costs }] = await Promise.all([
    supabase.from('consignments').select('*, customs(*)').eq('voyage_id', v.id).order('number'),
    supabase.from('shipments').select('id, scn, description, gross_weight, consignment_id, status').eq('voyage_id', v.id),
    supabase.from('shipments').select('id, scn, description').is('voyage_id', null).limit(200),
    supabase.from('containers').select('*').eq('voyage_id', v.id),
    supabase.from('logistics_costs').select('*, cost_allocations(amount, shipment_id)').eq('voyage_id', v.id).eq('level', 'voyage').order('invoice_date'),
  ]);
  const today = Date.now();
  return (
    <div>
      <PageHead title={v.description} back={{ href: '/app/sevkiyat/seferler', label: 'Seferler' }}
        meta={<><span className="code text-ink">{v.name}</span><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-gold" />{[v.origin_city, v.origin_country].filter(Boolean).join(', ') || '?'}<span className="text-muted">→</span><span className="h-2 w-2 rounded-full bg-ok" />{[v.dest_city, v.dest_country].filter(Boolean).join(', ') || '?'}</span><span>{sh?.length ?? 0} sevkiyat</span></>}>
        <Link href="/app/lojistik" className="btn-ghost">Haritada izle</Link>
      </PageHead>
      <div className="px-4 pt-4 sm:px-6"><RouteStrip v={v} cons={cons ?? []} /></div>
      <Tabs base={`/app/sevkiyat/seferler/${v.id}`} cur={tab} tabs={[['konsimento', 'Konşimentolar ve gümrük'], ['sevkiyat', `Sevkiyatlar (${sh?.length ?? 0})`], ['konteyner', 'Konteynerler'], ['maliyet', 'Sefer maliyetleri']]} />

      {tab === 'konsimento' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {(cons ?? []).map((c: any) => {
              const cu = c.customs ?? {};
              return (
                <section key={c.id} className="card p-4">
                  <p className="font-medium"><span className="font-mono text-gold">{c.number}</span> · {c.from_place ?? '?'} → {c.to_place ?? '?'} <span className="text-[12px] text-muted">{c.transport_mode} · {c.shipping_agent}</span></p>
                  <form action={updateConsignmentDates} className="mt-2 grid grid-cols-3 gap-1 text-[12px] sm:grid-cols-6"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="voyage_id" value={v.id} />
                    {[['etd', 'ETD'], ['atd', 'ATD'], ['eta_port', 'Liman ETA'], ['ata_port', 'Liman ATA'], ['eta', 'Saha ETA'], ['ata', 'Saha ATA']].map(([k, l]) => <label key={k}><span className="text-muted">{l}</span><input type="date" name={k} defaultValue={c[k] ?? ''} className="input !px-1 !py-1" /></label>)}
                    <button className="btn-ghost col-span-3 !py-1 sm:col-span-6">Tarihleri kaydet</button></form>
                  {c.has_customs && (
                    <form action={saveCustoms} className="mt-3 grid gap-2 rounded-lg border border-border/60 p-3 sm:grid-cols-3"><input type="hidden" name="consignment_id" value={c.id} /><input type="hidden" name="voyage_id" value={v.id} />
                      <p className="kicker sm:col-span-3">Gümrük</p>
                      <select name="customs_type" defaultValue={cu.customs_type ?? ''} className="input"><option value="">Rejim</option><option>Serbest dolaşım</option><option>Geçici ithalat</option><option>Dahilde işleme</option><option>Transit</option></select>
                      <input name="declaration_no" defaultValue={cu.declaration_no ?? ''} placeholder="Beyanname no" className="input" />
                      <input type="date" name="declaration_date" defaultValue={cu.declaration_date ?? ''} className="input" />
                      <input name="customs_point" defaultValue={cu.customs_point ?? ''} placeholder="Gümrük noktası" className="input" />
                      <input name="importer" defaultValue={cu.importer ?? ''} placeholder="İthalatçı" className="input" />
                      <input name="final_destination" defaultValue={cu.final_destination ?? ''} placeholder="Son varış" className="input" />
                      <label className="text-[11px] text-muted">Geçici ithalat bitiş<input type="date" name="expiration_date" defaultValue={cu.expiration_date ?? ''} className="input" /></label>
                      <label className="text-[11px] text-muted">Giriş<input type="date" name="at_in" defaultValue={cu.at_in ?? ''} className="input" /></label>
                      <label className="text-[11px] text-muted">Çıkış<input type="date" name="at_out" defaultValue={cu.at_out ?? ''} className="input" /></label>
                      <div className="text-[12px]"><p className="text-muted">İthalat evrakı</p>{IMP.map(([k, l]) => <label key={k} className="flex gap-1.5"><input type="checkbox" name={'imp_' + k} defaultChecked={!!cu.import_docs?.[k]} />{l}</label>)}</div>
                      <div className="text-[12px] sm:col-span-2"><p className="text-muted">İhracat evrakı</p><div className="grid grid-cols-2">{EXP.map(([k, l]) => <label key={k} className="flex gap-1.5"><input type="checkbox" name={'exp_' + k} defaultChecked={!!cu.export_docs?.[k]} />{l}</label>)}</div></div>
                      <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="custom_duty" defaultChecked={!!cu.custom_duty} /> Gümrük vergisi var</label>
                      <input name="notes" defaultValue={cu.notes ?? ''} placeholder="Not" className="input sm:col-span-2" />
                      <button className="btn-ghost sm:col-span-3">Gümrüğü kaydet</button>
                    </form>
                  )}
                </section>
              );
            })}
            {!cons?.length && <p className="text-sm text-muted">Konşimento yok.</p>}
          </div>
          <section className="card h-fit p-4"><p className="kicker">Yeni konşimento</p>
            <form action={addConsignment} className="mt-3 grid gap-2"><input type="hidden" name="voyage_id" value={v.id} />
              <div className="grid grid-cols-2 gap-1"><input name="from_place" placeholder="Nereden" className="input" /><input name="to_place" placeholder="Nereye" className="input" /></div>
              <select name="transport_mode" className="input"><option>Deniz</option><option>Kara</option><option>Hava</option><option>Demiryolu</option><option>Kombine</option></select>
              <input name="vehicle_info" placeholder="Gemi / araç bilgisi" className="input" />
              <input name="shipping_agent" placeholder="Acente" className="input" />
              <select name="shipment_type" className="input"><option>FCL</option><option>LCL</option><option>Break bulk</option><option>Proje kargo</option><option>Parsiyel</option></select>
              <label className="text-[11px] text-muted">ETD / liman ETA / saha ETA</label>
              <div className="grid grid-cols-3 gap-1"><input type="date" name="etd" className="input" /><input type="date" name="eta_port" className="input" /><input type="date" name="eta" className="input" /></div>
              <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="has_customs" defaultChecked /> Gümrüklü</label>
              <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="is_local_content" /> Yerli katkı</label>
              <button className="btn-gold">Ekle</button></form></section>
        </div>
      )}

      {tab === 'sevkiyat' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <section className="card p-2 lg:col-span-2">
            <table className="tbl"><thead><tr><th>SCN</th><th>Tanım</th><th>Konşimento</th><th className="text-end">Brüt kg</th></tr></thead>
              <tbody>{(sh ?? []).map((s) => <tr key={s.id}><td><Link href={`/app/sevkiyat/${s.id}`} className="font-mono text-gold">{s.scn}</Link></td><td>{s.description}</td><td>{(cons ?? []).find((c) => c.id === s.consignment_id)?.number ?? '—'}</td><td className="text-end">{fmtNum(s.gross_weight)}</td></tr>)}</tbody></table>
          </section>
          <section className="card h-fit p-4"><p className="kicker">Sevkiyat bağla</p>
            <form action={attachShipment} className="mt-3 grid gap-2"><input type="hidden" name="voyage_id" value={v.id} />
              <select name="shipment_id" className="input">{(free ?? []).map((s) => <option key={s.id} value={s.id}>{s.scn} · {s.description}</option>)}</select>
              <select name="consignment_id" className="input"><option value="">Konşimento</option>{(cons ?? []).map((c) => <option key={c.id} value={c.id}>{c.number}</option>)}</select>
              <button className="btn-gold">Bağla</button></form></section>
        </div>
      )}

      {tab === 'konteyner' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <section className="card p-2 lg:col-span-2">
            <table className="tbl"><thead><tr><th>No</th><th>Tip</th><th>Sahiplik</th><th>Liman varış</th><th className="text-end">Serbest gün</th><th>Demuraj</th></tr></thead>
              <tbody>{(cont ?? []).map((c) => {
                const over = c.ata_port && c.allowance_days != null ? Math.floor((today - new Date(c.ata_port).getTime()) / 864e5) - c.allowance_days : null;
                return <tr key={c.id}><td className="font-mono">{c.container_no}</td><td>{c.container_type}</td><td>{c.ownership === 'shipper' ? 'Gönderici (SOC)' : 'Taşıyıcı (COC)'}</td><td>{fmtDate(c.ata_port)}</td><td className="text-end">{c.allowance_days ?? '—'}</td><td>{over != null && !c.export_date ? (over > 0 ? <span className="text-danger">{over} gün aşım</span> : <span className="text-ok">{-over} gün kaldı</span>) : '—'}</td></tr>;
              })}</tbody></table>
            {!cont?.length && <p className="p-3 text-sm text-muted">Konteyner yok.</p>}
          </section>
          <section className="card h-fit p-4"><p className="kicker">Konteyner ekle</p>
            <form action={addContainer} className="mt-3 grid gap-2"><input type="hidden" name="voyage_id" value={v.id} />
              <input name="container_no" required placeholder="MSCU1234567" className="input font-mono" />
              <select name="container_type" className="input"><option>20DC</option><option>40DC</option><option>40HC</option><option>20OT</option><option>40OT</option><option>40FR</option><option>20RF</option></select>
              <select name="ownership" className="input"><option value="carrier">Taşıyıcı (COC)</option><option value="shipper">Gönderici (SOC)</option></select>
              <div className="grid grid-cols-2 gap-1"><input name="tare_weight" placeholder="Dara kg" className="input" /><input name="allowance_days" placeholder="Serbest gün" className="input" /></div>
              <label className="text-[11px] text-muted">Liman varış</label><input type="date" name="ata_port" className="input" />
              <button className="btn-gold">Ekle</button></form></section>
        </div>
      )}

      {tab === 'maliyet' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {(costs ?? []).map((c: any) => {
              const dist = (c.cost_allocations ?? []).reduce((a: number, x: any) => a + Number(x.amount), 0);
              return (
                <section key={c.id} className="card p-4">
                  <p className="font-medium">{c.invoice_no} · {c.company} <span className="text-muted">→ {c.issued_to}</span><span className="float-end">{fmtNum(c.amount)} {c.currency}</span></p>
                  <p className="text-[12px] text-muted">{fmtDate(c.invoice_date)} · {c.description} {c.cost_code && `· ${c.cost_code}`} {c.is_backcharge && '· ters fatura'}</p>
                  <ul className="mt-2 text-[12px]">{(c.cost_allocations ?? []).map((a: any) => <li key={a.shipment_id} className="flex"><span className="flex-1 font-mono">{(sh ?? []).find((s) => s.id === a.shipment_id)?.scn}</span>{fmtNum(a.amount)}</li>)}</ul>
                  <form action={distributeVoyageCost} className="mt-2 flex items-center gap-2"><input type="hidden" name="cost_id" value={c.id} /><input type="hidden" name="voyage_id" value={v.id} />
                    <select name="basis" className="input !w-48 !py-1"><option value="weight">Brüt ağırlık oranında</option><option value="equal">Eşit</option></select>
                    <button className="btn-ghost !py-1">Sevkiyatlara dağıt</button>
                    <span className={`text-[12px] ${Math.abs(dist - Number(c.amount)) < 0.01 ? 'text-ok' : 'text-warn'}`}>{dist ? `dağıtılan ${fmtNum(dist)}` : 'dağıtılmadı'}</span></form>
                </section>
              );
            })}
            {!costs?.length && <p className="text-sm text-muted">Sefer maliyeti yok.</p>}
          </div>
          <section className="card h-fit p-4"><p className="kicker">Sefer maliyeti ekle</p><CostForm level="voyage" hidden={{ voyage_id: v.id }} action={addCost} /></section>
        </div>
      )}
    </div>
  );
}
