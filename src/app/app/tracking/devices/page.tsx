import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { mapTracker } from '@/lib/lojistik';
import { addTracker, toggleTracker } from './actions';

export const dynamic = 'force-dynamic';

const KL: Record<string, string> = { TELEMATICS: 'Araç telematiği', GPS_TRACKER: 'GPS tracker', PHONE: 'Şoför telefonu', AIRTAG: 'AirTag' };
const fmtT = (s: string) => (s ? `${+s.slice(8, 10)}.${s.slice(5, 7)} ${s.slice(11, 16)}` : '—');

export default async function Cihazlar({ searchParams }: { searchParams: { k?: string; ok?: string; err?: string } }) {
  const { supabase } = await requireActive();
  const [tr, tp] = await Promise.all([
    supabase.from('lg_tracker').select('*').order('code').limit(2000),
    supabase.from('lg_trip').select('code,status,vehicle_id,lg_vehicle(plate)').order('code').limit(2000),
  ]);
  if (tr.error) return <div className="p-10 text-sm text-muted">Takip cihazı tablosu henüz kurulmadı: <code>supabase/migrations/0021_lojistik_konum_gecmisi.sql</code> çalıştırılmalı.</div>;
  const all = (tr.data ?? []).map(mapTracker);
  const plate: Record<string, string> = Object.fromEntries((tp.data ?? []).map((t: any) => [t.code, t.lg_vehicle?.plate ?? '']));
  const k = searchParams.k ?? 'ALL';
  const rows = all.filter((x) => k === 'ALL' || x.kind === k);
  const counts = Object.fromEntries(['TELEMATICS', 'GPS_TRACKER', 'PHONE', 'AIRTAG'].map((x) => [x, all.filter((t) => t.kind === x).length]));
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

  return (
    <div className="min-w-0">
      <div className="antet bg-canvas flex flex-wrap items-end justify-between gap-3 border-b border-border px-6 py-5">
        <div><p className="kicker">Lojistik · takip cihazları</p><h1 className="tracking-[-0.01em] mt-1 text-[22px] font-semibold">Takip cihazları</h1>
          <p className="mt-1 max-w-2xl text-[13px] text-muted">Araca, dorseye ya da yükün kendisine takılan cihazlar. Her cihazın konumu belirlenen aralıkla alınır ve seferin konum geçmişine yazılır.</p></div>
        <Link href="/app/tracking/history" className="btn-ghost">Konum geçmişi</Link>
      </div>
      {searchParams.ok && <p className="mx-4 mt-4 sm:mx-6 rounded-lg border border-ok/50 bg-ok/10 px-3 py-2 text-[13px]">{searchParams.ok} kodlu cihaz eklendi.</p>}
      {searchParams.err && <p className="mx-4 mt-4 sm:mx-6 rounded-lg border border-danger/50 bg-danger/10 px-3 py-2 text-[13px]">{searchParams.err}</p>}
      <div className="grid gap-6 p-4 sm:p-6 xl:grid-cols-[1fr_380px]">
        <section className="min-w-0 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {[['ALL', `Tümü ${all.length}`], ...Object.entries(KL).map(([x, l]) => [x, `${l} ${counts[x]}`])].map(([x, l]) => <Link key={x} href={`?k=${x}`} className={k === x ? 'btn-gold !py-1.5' : 'btn-ghost !py-1.5'}>{l}</Link>)}
          </div>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[900px] text-[12px]">
              <thead className="bg-surface-2 text-start text-muted"><tr>{['Kod', 'Tip', 'Ad', 'Seri / cihaz no', 'Sağlayıcı', 'Sefer · araç', 'Yük', 'Aralık', 'Son okuma', 'Durum', ''].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{rows.map((t) => (
                <tr key={t.code} className="border-t border-border/70">
                  <td className="px-3 py-2 font-mono">{t.code}</td><td className="px-3 py-2">{KL[t.kind]}</td><td className="px-3 py-2">{t.label}</td><td className="px-3 py-2 font-mono">{t.serial ?? '—'}</td><td className="px-3 py-2">{t.provider ?? '—'}</td>
                  <td className="px-3 py-2">{t.trip_code ? <Link className="text-gold" href={`/app/tracking/history?t=${t.trip_code}`}>{t.trip_code} · {plate[t.trip_code]}</Link> : '—'}</td>
                  <td className="px-3 py-2">{t.cargo_ref ?? '—'}</td><td className="px-3 py-2">{t.poll_minutes} dk</td><td className="px-3 py-2">{fmtT(t.last_fetch)}</td>
                  <td className="px-3 py-2">{t.active ? <span className="pill border-ok/50 text-ok">Aktif</span> : <span className="pill border-border text-muted">Pasif</span>}</td>
                  <td className="px-3 py-2"><form action={toggleTracker.bind(null, t.code, !t.active)}><button className="text-[12px] text-gold">{t.active ? 'Pasifleştir' : 'Aktifleştir'}</button></form></td>
                </tr>))}</tbody>
            </table>
          </div>
        </section>
        <aside className="space-y-4">
          <form action={addTracker} className="card space-y-3 p-4">
            <p className="text-[14px] font-semibold">Yeni cihaz</p>
            <label className="block"><span className="label">Tip</span><select name="kind" className="input" defaultValue="GPS_TRACKER">{Object.entries(KL).map(([x, l]) => <option key={x} value={x}>{l}</option>)}</select></label>
            <label className="block"><span className="label">Ad</span><input name="label" required className="input" placeholder="ör. Reaktör R-101 sandık AirTag" /></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block"><span className="label">Seri / cihaz no</span><input name="serial" className="input" /></label>
              <label className="block"><span className="label">Sağlayıcı</span><input name="provider" className="input" placeholder="Teltonika, Apple…" /></label>
            </div>
            <label className="block"><span className="label">Bağlı sefer</span><select name="trip" className="input"><option value="">— seçilmedi —</option>{(tp.data ?? []).map((t: any) => <option key={t.code} value={t.code}>{t.code} · {t.lg_vehicle?.plate}</option>)}</select></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block"><span className="label">Yük (paket / PO)</span><input name="cargo" className="input" /></label>
              <label className="block"><span className="label">Okuma aralığı (dk)</span><input name="poll" type="number" min={1} max={1440} defaultValue={15} className="input" /></label>
            </div>
            <label className="block"><span className="label">Not</span><input name="note" className="input" /></label>
            <button className="btn-gold w-full justify-center">Cihazı ekle</button>
          </form>
          <div className="card space-y-2 p-4 text-[12px]">
            <p className="text-[14px] font-semibold">Konum nasıl alınır?</p>
            <p><strong>Telematik / GPS tracker:</strong> Cihaz ya da sağlayıcısı, konumu düzenli aralıkla aşağıdaki adrese gönderir (en güvenilir yol; dakikalık konum, hız, kontak bilgisi).</p>
            <p><strong>Şoför telefonu:</strong> Şoför uygulaması açıkken konum gönderir.</p>
            <p><strong>AirTag:</strong> Apple'ın AirTag konumunu başka uygulamalara veren resmi bir arayüzü yok. Konum ancak Find My hesabının bağlı olduğu bir Mac/iPhone üzerinde çalışan bir köprü uygulamasıyla okunup bu adrese gönderilebilir; konum yaklaşık ve düzensizdir (yakından iPhone geçtiğinde güncellenir). Yük takibi için yedek kaynak olarak uygun, araç takibinin ana kaynağı olarak değil.</p>
            <p className="pt-1 font-semibold">Konum gönderme adresi</p>
            <pre className="overflow-x-auto rounded-lg bg-surface-2 p-2 text-[11px]">{`POST ${site}/api/tracking/position
x-lg-token: <LG_INGEST_TOKEN>
{ "tracker": "TRK-0001", "lat": 41.01, "lng": 28.97,
  "ts": "2026-11-24T14:05:00+03:00",
  "speed": 64, "accuracy": 15 }`}</pre>
            <p className="text-muted">Tek kayıt ya da 500'e kadar kayıt dizisi gönderilebilir. Cihaz kodu yerine seri numarası da kullanılabilir.</p>
          </div>
        </aside>
      </div>
    </div>);
}
