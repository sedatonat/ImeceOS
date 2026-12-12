import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { StatusPill, StatusMark } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { saveDaily, addDailyLine, delDailyLine, setDailyStatus } from '../../actions';
import ConfirmButton from '@/components/ConfirmButton';
import { withOk } from '@/lib/fail';

// Kayıt eylemleri saha/actions.ts'te; burada ortak başarı bandı için sarılır (src/lib/fail.ts · withOk).
const ST_MSG: Record<string, string> = { draft: 'Rapor taslağa alındı.', submitted: 'Rapor gönderildi; onay bekliyor.', approved: 'Rapor onaylandı.' };
async function saveOk(f: FormData) { 'use server'; await withOk(() => saveDaily(f), 'Rapor kaydedildi.'); }
async function statusOk(f: FormData) { 'use server'; await withOk(() => setDailyStatus(f), ST_MSG[String(f.get('to'))] ?? 'Durum değişti.'); }
async function addLineOk(f: FormData) { 'use server'; await withOk(() => addDailyLine(f), 'Kalem eklendi.'); }
async function delLineOk(f: FormData) { 'use server'; await withOk(() => delDailyLine(f), 'Kalem silindi.'); }

const CAT: Record<string, string> = { progress: 'Yapılan iş (imalat)', material: 'Gelen malzeme', concrete: 'Beton dökümü', equipment_in: 'Sahaya giren/çıkan ekipman', instruction: 'Talimat / saha yazışması', delay: 'Gecikme / engel', other: 'Diğer' };

export default async function GunlukDetay({ params }: { params: { id: string } }) {
  const { supabase } = await requireActive();
  const { data: r } = await supabase.from('daily_reports').select('*, projects(job_no, name)').eq('id', params.id).maybeSingle();
  if (!r) notFound();
  const d = r.report_date;
  const [{ data: lines }, { data: ts }, { data: eq }, { data: hse }, { data: ir }, { data: permits }] = await Promise.all([
    supabase.from('daily_report_lines').select('*').eq('report_id', r.id).order('category'),
    supabase.from('timesheets').select('crew, trade, headcount, hours, overtime_hours, wps_code, vendors(name)').eq('project_id', r.project_id).eq('work_date', d),
    supabase.from('equipment_logs').select('hours, idle_hours, fuel_lt, kind, equipment!inner(code, name, project_id)').eq('log_date', d).eq('equipment.project_id', r.project_id),
    supabase.from('hse_events').select('number, event_type, description').eq('project_id', r.project_id).eq('event_date', d),
    supabase.from('inspection_requests').select('number, activity, result').eq('project_id', r.project_id).eq('inspection_date', d),
    supabase.from('work_permits').select('number, permit_type, location, status').eq('project_id', r.project_id).lte('valid_from', d + 'T23:59').gte('valid_to', d + 'T00:00'),
  ]);
  const mh = (ts ?? []).reduce((a, t) => a + t.headcount * (Number(t.hours) + Number(t.overtime_hours)), 0);
  const A = ({ n, l }: { n: string; l: string }) => <label className="block text-[12px] text-muted sm:col-span-2">{l}<textarea name={n} defaultValue={(r as any)[n] ?? ''} rows={3} className="input mt-1" /></label>;
  return (
    <div>
      <PageHead title={`Günlük rapor · ${fmtDate(d)}`} back={{ href: '/app/saha/gunluk', label: 'Günlük raporlar' }} status={<StatusMark s={r.status} label={({ draft: 'Taslak', submitted: 'Gönderildi', approved: 'Onaylı' } as any)[r.status] ?? r.status} />}
        meta={<><span>{(r as any).projects?.job_no} · {(r as any).projects?.name}</span></>}>
        <a href={`/api/yazdir?t=gunluk&id=${r.id}`} className="btn-ghost hidden">Yazdır</a>
        {['draft', 'submitted', 'approved'].filter((s) => s !== r.status).map((s) => <form key={s} action={statusOk}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value={s} /><button className="btn-ghost">→ {({ draft: 'Taslak', submitted: 'Gönder', approved: 'Onayla' } as any)[s]}</button></form>)}
      </PageHead>
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-2">
        <form action={saveOk} className="card grid gap-3 p-4 sm:grid-cols-4">
          <input type="hidden" name="_id" value={r.id} /><input type="hidden" name="project_id" value={r.project_id} /><input type="hidden" name="report_date" value={d} />
          <label className="text-[12px] text-muted sm:col-span-2">Hava<input name="weather" defaultValue={r.weather ?? ''} className="input mt-1" /></label>
          <label className="text-[12px] text-muted">Min °C<input name="temp_min" defaultValue={r.temp_min ?? ''} className="input mt-1" /></label>
          <label className="text-[12px] text-muted">Maks °C<input name="temp_max" defaultValue={r.temp_max ?? ''} className="input mt-1" /></label>
          <label className="text-[12px] text-muted sm:col-span-2">Rüzgâr<input name="wind" defaultValue={r.wind ?? ''} className="input mt-1" /></label>
          <label className="text-[12px] text-muted sm:col-span-2">Duruş (saat)<input name="work_stopped_hours" defaultValue={r.work_stopped_hours ?? 0} className="input mt-1" /></label>
          <A n="work_done" l="Yapılan işlerin özeti" /><A n="planned_tomorrow" l="Yarın planlanan" /><A n="delays" l="Gecikmeler / engeller / bekleyen bilgi" /><A n="incidents" l="Olaylar" /><A n="visitors" l="Ziyaretçiler / denetimler" />
          <div className="sm:col-span-4"><button className="btn-gold">Kaydet</button></div>
        </form>
        <div className="space-y-4">
          <section className="card p-4">
            <p className="mb-2 font-semibold">İnsan gücü · {(ts ?? []).reduce((a, t) => a + t.headcount, 0)} kişi · {fmtNum(mh, 0)} adam-saat <Link href={`/app/saha/puantaj?yeni=1&p=${r.project_id}`} className="ms-2 text-[12px] text-gold">+ puantaj</Link></p>
            <table className="tbl"><thead><tr><th>Ekip</th><th>Meslek</th><th>Firma</th><th>WPS</th><th className="text-end">Kişi</th><th className="text-end">Saat</th></tr></thead>
              <tbody>{(ts ?? []).map((t: any, i) => <tr key={i}><td>{t.crew}</td><td>{t.trade}</td><td>{t.vendors?.name ?? 'Kendi'}</td><td>{t.wps_code}</td><td className="text-end">{t.headcount}</td><td className="text-end">{fmtNum(Number(t.hours) + Number(t.overtime_hours), 1)}</td></tr>)}</tbody></table>
          </section>
          <section className="card p-4">
            <p className="mb-2 font-semibold">Ekipman</p>
            <table className="tbl"><tbody>{(eq ?? []).map((e: any, i) => <tr key={i}><td>{e.equipment.code}</td><td>{e.equipment.name}</td><td>{e.kind}</td><td className="text-end">{fmtNum(e.hours, 1)} s</td><td className="text-end">rölanti {fmtNum(e.idle_hours, 1)}</td></tr>)}</tbody></table>
            {!eq?.length && <p className="text-[12px] text-muted">Bu tarihte ekipman kaydı yok.</p>}
          </section>
          <section className="card p-4 text-[13px]">
            <p className="mb-1 font-semibold">Kalite ve İSG</p>
            {(ir ?? []).map((x) => <p key={x.number}>Muayene {x.number}: {x.activity} · {x.result}</p>)}
            {(hse ?? []).map((x) => <p key={x.number} className="text-warn">İSG {x.number}: {x.event_type} · {x.description}</p>)}
            {(permits ?? []).map((x) => <p key={x.number} className="text-muted">İzin {x.number}: {x.permit_type} · {x.location} · {x.status}</p>)}
            {!ir?.length && !hse?.length && !permits?.length && <p className="text-[12px] text-muted">Kayıt yok.</p>}
          </section>
        </div>
        <section className="card p-4 xl:col-span-2">
          <p className="mb-2 font-semibold">Rapor kalemleri</p>
          <form action={addLineOk} data-reset className="grid gap-2 sm:grid-cols-8 sm:items-end">
            <input type="hidden" name="report_id" value={r.id} />
            <label className="block sm:col-span-2"><span className="label">Tür</span><select name="category" className="input">{Object.entries(CAT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="block sm:col-span-2"><span className="label">Açıklama *</span><input name="description" required placeholder="ör. B blok 3. kat döşeme betonu" className="input" /></label>
            <label className="block"><span className="label">Miktar</span><input name="qty" inputMode="decimal" className="input" /></label>
            <label className="block"><span className="label">Birim</span><input name="unit" className="input" /></label>
            <label className="block"><span className="label">WPS</span><input name="wps_code" className="input font-mono" /></label>
            <button className="btn-gold">Ekle</button>
          </form>
          {Object.entries(CAT).map(([k, l]) => { const L = (lines ?? []).filter((x) => x.category === k); return L.length ? (
            <div key={k} className="mt-3"><p className="kicker">{l}</p>
              <table className="tbl"><tbody>{L.map((x) => <tr key={x.id}><td>{x.description}</td><td className="text-end">{x.qty !== null ? `${fmtNum(x.qty, 2)} ${x.unit ?? ''}` : ''}</td><td>{x.wps_code}</td><td className="w-10"><form action={delLineOk}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="report_id" value={r.id} /><ConfirmButton className="rounded p-1 text-danger" title="Kalem silinsin mi?" message={<>“{x.description}” rapordan silinir; geri alınamaz.</>} confirmLabel="Sil"><span aria-hidden>✕</span><span className="sr-only">Kalemi sil</span></ConfirmButton></form></td></tr>)}</tbody></table></div>) : null; })}
        </section>
      </div>
    </div>
  );
}
