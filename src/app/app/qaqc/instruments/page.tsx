import DateField from '@/components/DateField';
import { requireActive } from '@/lib/session';
import { Pill, StatusTabs } from '@/components/ui';
import { CAL_STATE, INSTR_STATUS, QC, today } from '@/lib/qaqc';
import { Empty, F, Flash, Head, NotInstalled, VendorSelect, lookups } from '../ui';
import { calibrate, saveInstrument } from '../actions';

export const dynamic = 'force-dynamic';

/** Ölçüm ve test cihazları · kalibrasyon (ISO 9001 7.1.5). Süresi geçen cihaz kilitlenir: test kaydında kullanılamaz. */
export default async function Instruments({ searchParams: sp }: { searchParams: { s?: string; ok?: string; err?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const [{ data }, { data: dept }] = await Promise.all([supabase.from('qc_instrument_status').select('*').order('code'), supabase.rpc('qc_is_dept')]);
  const rows = data ?? [];
  const tab = sp.s ?? 'all';
  const list = rows.filter((r: any) => tab === 'all' || r.cal_state === tab || (tab === 'LOCK' && ['EXPIRED', 'MISSING'].includes(r.cal_state)));
  return (
    <div className="min-w-0">
      <Head kicker="kalibrasyon" title="Ölçüm cihazları"
        sub="Total station, nivo, test presi, manometre, tork anahtarı, megger, paspay ölçer… Kalibrasyon tarihi girilince sonraki tarih aralıktan hesaplanır. Süresi geçen ya da kalibrasyonsuz cihaz testte seçilemez (veritabanı kilidi); 30 gün kala uyarı verilir." />
      <Flash sp={sp} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatusTabs tabs={[['all', 'Tümü'], ['VALID', 'Geçerli'], ['EXPIRING', 'Bitiyor'], ['LOCK', 'Kilitli']].map(([k, l]) => ({ k, l, n: rows.filter((r: any) => k === 'all' || r.cal_state === k || (k === 'LOCK' && ['EXPIRED', 'MISSING'].includes(r.cal_state))).length, tone: k === 'LOCK' ? 'danger' as const : k === 'EXPIRING' ? 'warn' as const : undefined }))} cur={tab} href={(k) => `${QC}/instruments?s=${k}`} />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          {list.length ? (
            <div className="card overflow-x-auto"><table className="tbl min-w-[860px]">
              <thead><tr><th>Kod</th><th>Cihaz</th><th>Seri no</th><th>Zimmet</th><th>Son kal.</th><th>Sonraki</th><th>Durum</th><th>Kalibrasyon işle</th></tr></thead>
              <tbody>{list.map((r: any) => (
                <tr key={r.id} className={['EXPIRED', 'MISSING'].includes(r.cal_state) ? 'bg-danger/[0.04]' : ''}>
                  <td className="code">{r.code}</td>
                  <td>{r.name}<span className="block text-[11px] text-muted">{[r.kind, r.make, r.model].filter(Boolean).join(' · ')} · {INSTR_STATUS[r.status]}</span></td>
                  <td className="text-[12px]">{r.serial_no}</td>
                  <td className="text-[12px]">{r.holder}{r.project_id ? <span className="block text-muted">{L.pj[r.project_id]?.job_no}</span> : null}</td>
                  <td className="text-[12px] tabular-nums">{r.last_cal ?? '—'}<span className="block text-muted">{r.cert_no}</span></td>
                  <td className={`text-[12px] tabular-nums ${r.cal_state === 'EXPIRED' ? 'text-danger' : r.cal_state === 'EXPIRING' ? 'text-warn' : ''}`}>{r.cal_due ?? '—'}<span className="block text-muted">{r.interval_months} ay</span></td>
                  <td><Pill tone={CAL_STATE[r.cal_state]?.tone}>{CAL_STATE[r.cal_state]?.l}</Pill></td>
                  <td>{dept ? <form action={calibrate.bind(null, r.id)} className="flex gap-1"><DateField name="last_cal" defaultValue={today()} className="input !w-36 !py-1 text-[12px]" /><input name="cert_no" placeholder="Sertifika" className="input !w-24 !py-1 text-[12px]" /><button className="btn-ghost !px-2 !py-1 text-[12px]">İşle</button></form> : <span className="text-[11px] text-muted">Kalite</span>}</td>
                </tr>))}</tbody></table></div>) : <Empty t="Cihaz yok" />}
          <form action={saveInstrument} className="card space-y-3 self-start p-4">
            <p className="font-semibold">Cihaz ekle</p>
            <F l="Ad"><input name="name" required className="input" placeholder="Dijital su terazisi" /></F>
            <div className="grid grid-cols-2 gap-2">
              <F l="Tür"><input name="kind" className="input" placeholder="Ölçme" /></F>
              <F l="Seri no"><input name="serial_no" className="input" /></F>
              <F l="Marka"><input name="make" className="input" /></F>
              <F l="Model"><input name="model" className="input" /></F>
              <F l="Aralık (ay)"><input name="interval_months" defaultValue={12} inputMode="numeric" className="input" /></F>
              <F l="Durum"><select name="status" className="input">{Object.entries(INSTR_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
              <F l="Son kalibrasyon"><DateField name="last_cal" className="input" /></F>
              <F l="Sertifika no"><input name="cert_no" className="input" /></F>
            </div>
            <F l="Proje"><select name="project_id" className="input"><option value="">Merkez</option>{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select></F>
            <F l="Zimmet (kişi / ekip)"><input name="holder" className="input" /></F>
            <F l="Kalibrasyon kuruluşu"><VendorSelect vendors={L.vendors} name="cal_vendor_id" types={['service']} /></F>
            <button className="btn-gold w-full" disabled={!dept}>Kaydet</button>
            {!dept && <p className="text-[11px] text-muted">Cihaz kaydı yalnız Kalite ekibine açık.</p>}
          </form>
        </div>
      </div>
    </div>
  );
}
