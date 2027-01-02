import { tx, L, uiLang } from '@/lib/tx';
import { Pill } from '@/components/ui';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import Tabs from '@/components/Tabs';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum, fmtMoney } from '@/lib/format';
import { daysLeft } from '@/lib/containers';
import { todayIst } from '@/lib/day';
import { loadBoxes } from '@/lib/supply-gaps-server';
import { addConsignment, updateConsignmentDates, saveCustoms, addContainer, attachShipment, addCost, distributeVoyageCost, updateVoyage, updateConsignment } from '../../actions';
import VoyageFields from '../../VoyageFields';
import CostForm from '../../CostForm';
import FreightAsk from '../../FreightAsk';
import RouteStrip from '@/components/RouteStrip';

const IMP: [string, string][] = L([['submitted_to_site', 'Delivered to site'], ['granted_by_government', 'Official approval obtained'], ['sds', 'SDS']]);
const EXP: [string, string][] = L([['waybill', 'Bill of lading / CMR'], ['invoice', 'Invoice'], ['packing_list', 'Packing list'], ['atr', 'A.TR'], ['co', 'Certificate of origin'], ['sds', 'SDS'], ['exporter', 'Exporter documents'], ['bank', 'Bank documents']]);

// Keys are the values stored in the database.
const CUSTOMS_TYPE: Record<string, string> = L({ 'Serbest dolaşım': 'Free circulation', 'Geçici ithalat': 'Temporary import', 'Dahilde işleme': 'Inward processing', 'Transit': 'Transit' });
const TRANSPORT_MODE: Record<string, string> = L({ 'Deniz': 'Sea', 'Kara': 'Road', 'Hava': 'Air', 'Demiryolu': 'Rail', 'Kombine': 'Combined' });
const SHIPMENT_TYPE: Record<string, string> = L({ 'FCL': 'FCL', 'LCL': 'LCL', 'Break bulk': 'Break bulk', 'Proje kargo': 'Project cargo', 'Parsiyel': 'Part load' });

export default async function VoyageDetail(props: { params: Promise<{ id: string }>; searchParams: Promise<{ sekme?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase } = await requireActive();
  const { data: v } = await supabase.from('voyages').select('*').eq('id', params.id).maybeSingle();
  if (!v) notFound();
  const tab = searchParams.sekme ?? 'konsimento';
  const [{ data: cons }, { data: sh }, { data: free }, { data: cont }, { data: costs }, { data: ctypes }] = await Promise.all([
    supabase.from('consignments').select('*, customs(*)').eq('voyage_id', v.id).order('number'),
    supabase.from('shipments').select('id, scn, description, gross_weight, consignment_id, status').eq('voyage_id', v.id),
    supabase.from('shipments').select('id, scn, description').is('voyage_id', null).limit(200),
    supabase.from('containers').select('*').eq('voyage_id', v.id),
    supabase.from('logistics_costs').select('*, cost_allocations(amount, shipment_id)').eq('voyage_id', v.id).eq('level', 'voyage').order('invoice_date'),
    supabase.from('ref_container_types').select('*').order('iso_code'),
  ]);
  // ISO size-type reference (0095): HC flag and TEU per container; falls back to the old free type when not linked.
  const ct = new Map(((ctypes ?? []) as any[]).map((t) => [t.iso_code, t]));
  const teu = ((cont ?? []) as any[]).reduce((a, c) => a + Number(ct.get(c.iso_type)?.teu ?? 0), 0);
  const ctLabel = (t: any) => (uiLang() === 'tr' ? t.label_tr : t.label_en);
  const clock = tab === 'konteyner' ? await loadBoxes(supabase, 3650).catch(() => []) : [];
  const [{ data: projects }, { data: cur }] = await Promise.all([supabase.from('projects').select('id, job_no, name').order('job_no'), supabase.from('currencies').select('code').order('code')]);
  return (
    <div>
      <PageHead title={v.description} back={{ href: '/app/shipments/voyages', label: tx('Voyages') }}
        meta={<><span className="code text-ink">{v.name}</span><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-gold" />{[v.origin_city, v.origin_country].filter(Boolean).join(', ') || '?'}<span className="text-muted">→</span><span className="h-2 w-2 rounded-full bg-ok" />{[v.dest_city, v.dest_country].filter(Boolean).join(', ') || '?'}</span><span>{tx('{n} shipments', { n: sh?.length ?? 0 })}</span></>}>
        <Link href="/app/tracking" className="btn-ghost">{tx('Track on map')}</Link>
      </PageHead>
      <div className="px-4 pt-4 sm:px-6"><RouteStrip v={v} cons={cons ?? []} /></div>
      <Tabs base={`/app/shipments/voyages/${v.id}`} cur={tab} tabs={[['konsimento', tx('Bills of lading and customs')], ['sevkiyat', `${tx('Shipments')} (${sh?.length ?? 0})`], ['konteyner', tx('Containers')], ['maliyet', tx('Voyage costs')], ['ana', tx('Voyage details')]]} />

      {tab === 'ana' && <form action={updateVoyage} className="card m-4 grid max-w-3xl gap-3 p-5 sm:m-6"><input type="hidden" name="id" value={v.id} /><VoyageFields projects={projects ?? []} v={v} /><button className="btn-gold sm:w-32">{tx('Save')}</button></form>}

      {tab === 'konsimento' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {(cons ?? []).map((c: any) => {
              const cu = c.customs ?? {};
              return (
                <section key={c.id} className="card p-4">
                  <p className="font-medium"><span className="font-mono text-gold">{c.number}</span> · {c.from_place ?? '?'} → {c.to_place ?? '?'} <span className="text-[12px] text-muted">{TRANSPORT_MODE[c.transport_mode] ?? c.transport_mode} · {c.shipping_agent}</span></p>
                  <form action={updateConsignment} className="mt-2 grid gap-1 sm:grid-cols-3"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="voyage_id" value={v.id} />
                    <input name="waybill_no" defaultValue={c.waybill_no ?? ''} placeholder={tx('Waybill #')} className="input" />
                    <select name="transport_mode" defaultValue={c.transport_mode ?? ''} className="input"><option value="">—</option>{Object.entries(TRANSPORT_MODE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                    <input name="vehicle_info" defaultValue={c.vehicle_info ?? ''} placeholder={tx('Vessel / vehicle details')} className="input" />
                    <input name="shipping_agent" defaultValue={c.shipping_agent ?? ''} placeholder={tx('Agent')} className="input" />
                    <select name="shipment_type" defaultValue={c.shipment_type ?? ''} className="input"><option value="">—</option>{Object.entries(SHIPMENT_TYPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                    <input name="notes" defaultValue={c.notes ?? ''} placeholder={tx('Note')} className="input" />
                    <button className="btn-ghost !py-1 sm:col-span-3">{tx('Save waybill')}</button></form>
                  <form action={updateConsignmentDates} className="mt-2 grid grid-cols-3 gap-1 text-[12px] sm:grid-cols-6"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="voyage_id" value={v.id} />
                    {[['etd', 'ETD'], ['atd', 'ATD'], ['eta_port', tx('Port ETA')], ['ata_port', tx('Port ATA')], ['eta', tx('Site ETA')], ['ata', tx('Site ATA')]].map(([k, l]) => <label key={k}><span className="text-muted">{l}</span><DateField name={k} defaultValue={c[k] ?? ''} className="input !px-1 !py-1" /></label>)}
                    <button className="btn-ghost col-span-3 !py-1 sm:col-span-6">{tx('Save dates')}</button></form>
                  {c.has_customs && (
                    <form action={saveCustoms} className="mt-3 grid gap-2 rounded-lg border border-border/60 p-3 sm:grid-cols-3"><input type="hidden" name="consignment_id" value={c.id} /><input type="hidden" name="voyage_id" value={v.id} />
                      <p className="kicker sm:col-span-3">{tx('Customs')}</p>
                      <select name="customs_type" defaultValue={cu.customs_type ?? ''} className="input"><option value="">{tx('Regime')}</option>{Object.entries(CUSTOMS_TYPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                      <input name="declaration_no" defaultValue={cu.declaration_no ?? ''} placeholder={tx('Declaration no.')} className="input" />
                      <DateField name="declaration_date" defaultValue={cu.declaration_date ?? ''} className="input" />
                      <input name="customs_point" defaultValue={cu.customs_point ?? ''} placeholder={tx('Customs point')} className="input" />
                      <input name="importer" defaultValue={cu.importer ?? ''} placeholder={tx('Importer')} className="input" />
                      <input name="final_destination" defaultValue={cu.final_destination ?? ''} placeholder={tx('Final destination')} className="input" />
                      <label className="text-[11px] text-muted">{tx('Temporary import expiry')}<DateField name="expiration_date" defaultValue={cu.expiration_date ?? ''} className="input" /></label>
                      <label className="text-[11px] text-muted">{tx('Entry date')}<DateField name="at_in" defaultValue={cu.at_in ?? ''} className="input" /></label>
                      <label className="text-[11px] text-muted">{tx('Exit')}<DateField name="at_out" defaultValue={cu.at_out ?? ''} className="input" /></label>
                      <div className="text-[12px]"><p className="text-muted">{tx('Import documents')}</p>{IMP.map(([k, l]) => <label key={k} className="flex gap-1.5"><input type="checkbox" name={'imp_' + k} defaultChecked={!!cu.import_docs?.[k]} />{l}</label>)}</div>
                      <div className="text-[12px] sm:col-span-2"><p className="text-muted">{tx('Export documents')}</p><div className="grid grid-cols-2">{EXP.map(([k, l]) => <label key={k} className="flex gap-1.5"><input type="checkbox" name={'exp_' + k} defaultChecked={!!cu.export_docs?.[k]} />{l}</label>)}</div></div>
                      <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="custom_duty" defaultChecked={!!cu.custom_duty} /> {tx('Customs duty applies')}</label>
                      <input name="notes" defaultValue={cu.notes ?? ''} placeholder={tx('Note')} className="input sm:col-span-2" />
                      <button className="btn-ghost sm:col-span-3">{tx('Save customs')}</button>
                    </form>
                  )}
                </section>
              );
            })}
            {!cons?.length && <p className="text-sm text-muted">{tx('No bills of lading.')}</p>}
          </div>
          <section className="card h-fit p-4"><p className="kicker">{tx('New bill of lading')}</p>
            <form action={addConsignment} className="mt-3 grid gap-2"><input type="hidden" name="voyage_id" value={v.id} />
              <div className="grid grid-cols-2 gap-1"><input name="from_place" placeholder={tx('From')} className="input" /><input name="to_place" placeholder={tx('Going to')} className="input" /></div>
              <select name="transport_mode" className="input">{Object.entries(TRANSPORT_MODE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <input name="vehicle_info" placeholder={tx('Vessel / vehicle details')} className="input" />
              <input name="waybill_no" placeholder={tx('Waybill #')} className="input" />
              <input name="notes" placeholder={tx('Note')} className="input" />
              <input name="shipping_agent" placeholder={tx('Agent')} className="input" />
              <select name="shipment_type" className="input">{Object.entries(SHIPMENT_TYPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <label className="text-[11px] text-muted">{tx('ETD / port ETA / site ETA')}</label>
              <div className="grid grid-cols-3 gap-1"><DateField name="etd" className="input" /><DateField name="eta_port" className="input" /><DateField name="eta" className="input" /></div>
              <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="has_customs" defaultChecked /> {tx('Customs cleared route')}</label>
              <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="is_local_content" /> {tx('Local content')}</label>
              <button className="btn-gold">{tx('Add')}</button></form></section>
        </div>
      )}

      {tab === 'sevkiyat' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <section className="card p-2 lg:col-span-2">
            <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>SCN</th><th>{tx('Item name')}</th><th>{tx('Bill of lading')}</th><th className="text-end">{tx('Gross kg')}</th></tr></thead>
              <tbody>{(sh ?? []).map((s) => <tr key={s.id}><td><Link href={`/app/shipments/${s.id}`} className="font-mono text-gold">{s.scn}</Link></td><td>{s.description}</td><td>{(cons ?? []).find((c) => c.id === s.consignment_id)?.number ?? '—'}</td><td className="text-end">{fmtNum(s.gross_weight)}</td></tr>)}</tbody></table></div>
          </section>
          <section className="card h-fit p-4"><p className="kicker">{tx('Attach shipment')}</p>
            <form action={attachShipment} className="mt-3 grid gap-2"><input type="hidden" name="voyage_id" value={v.id} />
              <select name="shipment_id" className="input">{(free ?? []).map((s) => <option key={s.id} value={s.id}>{s.scn} · {s.description}</option>)}</select>
              <select name="consignment_id" className="input"><option value="">{tx('Bill of lading')}</option>{(cons ?? []).map((c) => <option key={c.id} value={c.id}>{c.number}</option>)}</select>
              <button className="btn-gold">{tx('Attach')}</button></form></section>
        </div>
      )}

      {tab === 'konteyner' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <section className="card p-2 lg:col-span-2">
            <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('No.')}</th><th>{tx('Container type')}</th><th>{tx('ISO type code')}</th><th>{tx('Container ownership')}</th><th>{tx('Port arrival')}</th><th className="text-end">{tx('Free days')}</th><th>{tx('Demurrage')}</th></tr></thead>
              <tbody>{(cont ?? []).map((c) => {
                const box = clock.find((b) => b.id === c.id), left = box ? daysLeft(box, todayIst()) : null;
                return <tr key={c.id}><td className="font-mono">{c.container_no}{c.no_override_reason && <span className="block text-[10px] text-warn" title={c.no_override_reason}>{tx('Container number check digit is wrong')}</span>}</td><td>{c.container_type}{ct.get(c.iso_type)?.is_high_cube && <span className="ms-1"><Pill tone="info" dot={false} title={tx('High cube (HC)')}>HC</Pill></span>}</td><td className="font-mono text-[12px]">{c.iso_type ?? '—'}</td><td>{c.ownership === 'shipper' ? tx('Shipper (SOC)') : tx('Carrier (COC)')}</td><td>{fmtDate(c.ata_port)}</td><td className="text-end">{c.allowance_days ?? '—'}</td><td>{left === null ? '—' : <Link href={`/app/logistics/containers?id=${c.id}`} className={`hover:underline ${left < 0 ? 'text-danger' : 'text-ok'}`}>{box!.back_on ? (left < 0 ? tx('handed back {n} days late', { n: -left }) : tx('handed back in time')) : left < 0 ? tx('{n} days over', { n: -left }) : tx('{n} days left', { n: left })}</Link>}</td></tr>;
              })}</tbody></table></div>
            {!cont?.length && <p className="p-3 text-sm text-muted">{tx('No containers.')}</p>}
            {!!cont?.length && <p className="p-3 text-[12px] text-muted">{tx('TEU total')}: <b className="font-mono text-ink">{fmtNum(teu, 2)}</b> · {tx('{n} containers', { n: cont.length })}</p>}
          </section>
          <section className="card h-fit p-4"><p className="kicker">{tx('Add container')}</p>
            <form action={addContainer} className="mt-3 grid gap-2"><input type="hidden" name="voyage_id" value={v.id} />
              <input name="container_no" required placeholder="MSCU1234567" className="input font-mono" />
              <label className="text-[11px] text-muted">{tx('ISO type code')}<select name="iso_type" defaultValue="22G1" className="input">{((ctypes ?? []) as any[]).map((t) => <option key={t.iso_code} value={t.iso_code}>{t.iso_code} · {ctLabel(t)}{t.is_high_cube ? ' · HC' : ''}</option>)}</select></label>
              {!ctypes?.length && <select name="container_type" className="input"><option>20DC</option><option>40DC</option><option>40HC</option><option>20OT</option><option>40OT</option><option>40FR</option><option>20RF</option></select>}
              <input name="no_override_reason" placeholder={tx('Save anyway: reason')} className="input" title={tx('Only needed when the check digit is wrong')} />
              <select name="ownership" className="input"><option value="carrier">{tx('Carrier (COC)')}</option><option value="shipper">{tx('Shipper (SOC)')}</option></select>
              <div className="grid grid-cols-2 gap-1"><input name="tare_weight" placeholder={tx('Tare kg')} className="input" /><input name="allowance_days" placeholder={tx('Free days')} className="input" /></div>
              <label className="text-[11px] text-muted">{tx('Port arrival')}</label><DateField name="ata_port" className="input" />
              <button className="btn-gold">{tx('Add')}</button></form></section>
        </div>
      )}

      {tab === 'maliyet' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            <FreightAsk supabase={supabase} voyage={v.id} n={sh?.length ?? 0} title={tx('Transport {name}', { name: [v.name, [v.origin_city, v.dest_city].filter(Boolean).join(' – ')].filter(Boolean).join(' · ') })} />
            {(costs ?? []).map((c: any) => {
              const dist = (c.cost_allocations ?? []).reduce((a: number, x: any) => a + Number(x.amount), 0);
              return (
                <section key={c.id} className="card p-4">
                  <p className="font-medium">{c.invoice_no} · {c.company} <span className="text-muted">→ {c.issued_to}</span><span className="float-end">{fmtMoney(c.amount)} {c.currency}</span></p>
                  <p className="text-[12px] text-muted">{fmtDate(c.invoice_date)} · {c.description} {c.cost_code && `· ${c.cost_code}`} {c.is_backcharge && `· ${tx('backcharge')}`}</p>
                  <ul className="mt-2 text-[12px]">{(c.cost_allocations ?? []).map((a: any) => <li key={a.shipment_id} className="flex"><span className="flex-1 font-mono">{(sh ?? []).find((s) => s.id === a.shipment_id)?.scn}</span>{fmtMoney(a.amount)}</li>)}</ul>
                  <form action={distributeVoyageCost} className="mt-2 flex items-center gap-2"><input type="hidden" name="cost_id" value={c.id} /><input type="hidden" name="voyage_id" value={v.id} />
                    <select name="basis" className="input !w-48 !py-1"><option value="weight">{tx('Pro rata by gross weight')}</option><option value="equal">{tx('Equal')}</option></select>
                    <button className="btn-ghost !py-1">{tx('Distribute to shipments')}</button>
                    <span className={`text-[12px] ${Math.abs(dist - Number(c.amount)) < 0.01 ? 'text-ok' : 'text-warn'}`}>{dist ? tx('distributed {amount}', { amount: fmtMoney(dist) }) : tx('not distributed')}</span></form>
                </section>
              );
            })}
            {!costs?.length && <p className="text-sm text-muted">{tx('No voyage costs.')}</p>}
          </div>
          <section className="card h-fit p-4"><p className="kicker">{tx('Add voyage cost')}</p><CostForm hidden={{ voyage_id: v.id }} action={addCost} currencies={(cur ?? []).map((c) => c.code)} /></section>
        </div>
      )}
    </div>
  );
}
