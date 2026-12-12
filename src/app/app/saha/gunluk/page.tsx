import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { saveDaily } from '../actions';
import { Field, SDot, StatusPill, SectionBar, type Tone } from '@/components/ui';
import { withOk } from '@/lib/fail';

/** Yeni rapor: kayıt kendi eylemiyle (saha/actions.ts) yapılır; dönüşte ortak başarı bandı çıkar. */
async function createDaily(f: FormData) {
  'use server';
  await withOk(() => saveDaily(f), 'Günlük rapor oluşturuldu. Yapılan işleri ve kalemleri ekleyip gönderin.');
}

const DST: Record<string, [string, Tone]> = { draft: ['Taslak', 'muted'], submitted: ['Gönderildi', 'warn'], approved: ['Onaylı', 'ok'] };
const WD = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

export default async function Gunluk({ searchParams }: { searchParams: { p?: string; d?: string } }) {
  const { supabase } = await requireActive();
  let q: any = supabase.from('daily_reports').select('id, project_id, report_date, weather, work_stopped_hours, status, projects(job_no)').order('report_date', { ascending: false }).limit(200);
  if (searchParams.p) q = q.eq('project_id', searchParams.p);
  const [{ data: rows }, { data: projects }, { data: ts }] = await Promise.all([q, supabase.from('projects').select('id, job_no, name').order('job_no'), supabase.from('timesheets').select('project_id, work_date, headcount, hours, overtime_hours').limit(5000)]);
  const mh = (p: string, d: string) => (ts ?? []).filter((t) => t.project_id === p && t.work_date === d).reduce((a, t) => a + t.headcount * (Number(t.hours) + Number(t.overtime_hours)), 0);
  // Kurul 44 kalan iş: takvim şeridi — seçili projede son 21 gün; rapor yoksa (pazar hariç) "eksik".
  const sel = searchParams.p ?? projects?.[0]?.id;
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Istanbul' }));
  const days = Array.from({ length: 21 }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() - (20 - i)); return d; });
  const byDay = new Map((rows ?? []).filter((r: any) => r.project_id === sel).map((r: any) => [r.report_date, r]));
  const missing = days.filter((d) => d.getDay() !== 0 && iso(d) < iso(today) && !byDay.has(iso(d))).length;
  const hc = (p: string, d: string) => (ts ?? []).filter((t) => t.project_id === p && t.work_date === d).reduce((a, t) => a + t.headcount, 0);
  return (
    <div>
      <PageHead title="Günlük saha raporu" kicker="Hava · insan gücü · ekipman · yapılan iş · gecikme · olay · ziyaretçi · yarın planı" />
      <div className="px-4 pt-4 sm:px-6 sm:pt-6">
        <section className="card overflow-hidden">
          <SectionBar title="Son 21 gün" sub={missing ? `${missing} iş gününde rapor eksik · güne tıkla: raporu aç ya da o tarihle oluştur` : 'Tüm iş günlerinin raporu var'}
            action={<form className="flex items-center gap-2"><select name="p" defaultValue={sel} className="input !w-56 !py-1 text-[12px]">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select><button className="btn-ghost !py-1 text-[12px]">Göster</button></form>} />
          <div className="flex gap-1.5 overflow-x-auto p-3">
            {days.map((d) => {
              const k = iso(d), r: any = byDay.get(k), sun = d.getDay() === 0, fut = k > iso(today), isToday = k === iso(today);
              const st = r ? DST[r.status] ?? [r.status, 'info' as Tone] : null;
              const href = r ? `/app/saha/gunluk/${r.id}` : `/app/saha/gunluk?p=${sel ?? ''}&d=${k}`;
              const tone: Tone = st ? st[1] : sun || fut || isToday ? 'muted' : 'danger';
              return (
                <a key={k} href={href} title={`${fmtDate(k)} · ${st ? st[0] : sun ? 'Pazar' : fut ? '' : 'Rapor yok'}`}
                  className={`flex w-12 shrink-0 flex-col items-center gap-1 rounded-xl border py-2 text-center transition hover:border-layer/60 ${isToday ? 'border-layer bg-surface' : 'border-border'} ${sun ? 'opacity-50' : ''}`}>
                  <span className="font-mono text-[10px] uppercase text-muted">{WD[d.getDay()]}</span>
                  <span className="num text-[15px] font-semibold">{d.getDate()}</span>
                  <SDot tone={tone} />
                </a>);
            })}
          </div>
          <div className="flex flex-wrap gap-4 border-t border-border px-4 py-2 text-[11px] text-muted">
            {(['ok', 'warn', 'muted', 'danger'] as Tone[]).map((t) => <span key={t} className="flex items-center gap-1.5"><SDot tone={t} />{t === 'ok' ? 'Onaylı' : t === 'warn' ? 'Gönderildi' : t === 'muted' ? 'Taslak / pazar / bugün' : 'Eksik'}</span>)}
          </div>
        </section>
      </div>
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <form action={createDaily} className="card space-y-3 p-4">
          <p className="font-semibold">Yeni günlük rapor</p>
          {/* Her alanın görünür etiketi var (yer tutucu etiket yerine geçmez; yazınca kaybolur). */}
          <Field label="Proje" required><select name="project_id" required defaultValue={sel ?? ''} className="input">{!sel && <option value="" disabled>Proje seçin</option>}{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
          <Field label="Rapor tarihi" required><DateField name="report_date" required defaultValue={searchParams.d ?? iso(today)} className="input" /></Field>
          <Field label="Hava durumu"><select name="weather" className="input"><option value="">—</option>{['Açık', 'Parçalı bulutlu', 'Kapalı', 'Yağmurlu', 'Karlı', 'Sisli', 'Fırtına'].map((w) => <option key={w}>{w}</option>)}</select></Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="En düşük °C"><input name="temp_min" inputMode="decimal" className="input" /></Field>
            <Field label="En yüksek °C"><input name="temp_max" inputMode="decimal" className="input" /></Field>
            <Field label="Rüzgâr"><input name="wind" placeholder="ör. 20 km/s KB" className="input" /></Field>
          </div>
          <Field label="Duruş (saat)" hint="Hava ya da başka nedenle çalışılamayan süre"><input name="work_stopped_hours" inputMode="decimal" placeholder="0" className="input" /></Field>
          <button className="btn-gold w-full">Oluştur ve detaya geç</button>
          <p className="text-[12px] text-muted">İnsan gücü puantajdan, ekipman kullanım kayıtlarından, İSG olayları ve muayeneler ilgili defterlerden rapora kendiliğinden gelir.</p>
        </form>
        <section className="card overflow-x-auto p-3 lg:col-span-2">
          <table className="tbl"><thead><tr><th>Tarih</th><th>Proje</th><th>Hava</th><th className="text-end">Kişi</th><th className="text-end">Adam-saat</th><th className="text-end">Duruş s.</th><th>Durum</th></tr></thead>
            <tbody>{(rows ?? []).map((r: any) => <tr key={r.id}><td><Link href={`/app/saha/gunluk/${r.id}`} className="text-gold">{fmtDate(r.report_date)}</Link></td><td>{r.projects?.job_no}</td><td>{r.weather}</td><td className="text-end">{hc(r.project_id, r.report_date)}</td><td className="text-end">{fmtNum(mh(r.project_id, r.report_date), 0)}</td><td className="text-end">{fmtNum(r.work_stopped_hours, 1)}</td><td><StatusPill s={r.status} label={DST[r.status]?.[0] ?? r.status} /></td></tr>)}</tbody></table>
          {!rows?.length && <p className="p-3 text-sm text-muted">Henüz rapor yok.</p>}
        </section>
      </div>
    </div>
  );
}
