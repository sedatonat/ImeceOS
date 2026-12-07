import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { INSP_KIND, INSP_RESULT, addDays, pill, today } from '@/lib/equipment';
import { Empty, Flash, Head, NotInstalled, Pill, lookups } from '../ui';

export const dynamic = 'force-dynamic';

/** Muayene: günlük kullanım öncesi kontrol (operatör), yasal periyodik kontrol (yetkili kişi), sevk öncesi ve dönüş kontrolü. */
export default async function Inspections({ searchParams: sp }: { searchParams: { k?: string; ok?: string; err?: string; warn?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const t = today();
  const [ins, as] = await Promise.all([
    supabase.from('eq_inspections').select('*').order('insp_date', { ascending: false }).order('created_at', { ascending: false }).limit(400),
    supabase.from('eq_assets').select('id, code, name, class_code, status, project_id').eq('status', 'ASSIGNED').order('code'),
  ]);
  const A = Object.fromEntries((as.data ?? []).map((a: any) => [a.id, a]));
  const { data: all } = await supabase.from('eq_assets').select('id, code, name');
  const AA = Object.fromEntries((all ?? []).map((a: any) => [a.id, a]));
  const k = sp.k ?? 'ALL';
  const rows = (ins.data ?? []).filter((i: any) => k === 'ALL' || i.kind === k || (k === 'FAIL' && i.result === 'FAIL'));
  const needDaily = (as.data ?? []).filter((a: any) => ['HEAVY', 'LIFT', 'TRANSPORT'].includes(L.cls[a.class_code]?.grp) && (L.cls[a.class_code]?.checklist ?? []).length);
  const doneToday = new Set((ins.data ?? []).filter((i: any) => i.kind === 'DAILY' && i.insp_date === t).map((i: any) => i.asset_id));
  const missing = needDaily.filter((a: any) => !doneToday.has(a.id));
  const periodicSoon = (ins.data ?? []).filter((i: any) => i.kind === 'PERIODIC' && i.next_due && i.next_due <= addDays(t, 30));
  return (
    <div className="min-w-0">
      <Head kicker="muayene" title="Muayene ve kontroller" sub="Günlük kontrolde bir madde uygun değilse 'notlu', birden fazlaysa RET; RET ekipmanı kilitler ve iş emri açar. Yasal periyodik kontrol raporu girildiğinde belge olarak da kaydedilir ve kilidi kaldırır.">
        <Link href="/app/equipment/inspections/new" className="btn-gold">Kontrol gir</Link>
      </Head>
      <Flash sp={sp} />
      <div className="space-y-4 p-4 sm:p-6">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="card p-4"><p className="kicker">Bugün günlük kontrolü eksik</p><p className={`mt-1 text-2xl font-semibold ${missing.length ? 'text-warn' : 'text-ok'}`}>{missing.length}</p><p className="text-[12px] text-muted">sahadaki {needDaily.length} kontrol listeli ekipmandan</p></div>
          <div className="card p-4"><p className="kicker">Son 7 gün RET</p><p className="mt-1 text-2xl font-semibold text-danger">{(ins.data ?? []).filter((i: any) => i.result === 'FAIL' && i.insp_date >= addDays(t, -7)).length}</p></div>
          <div className="card p-4"><p className="kicker">Periyodik kontrol · 30 gün</p><p className="mt-1 text-2xl font-semibold">{periodicSoon.length}</p><p className="text-[12px] text-muted">yetkili kişi / kuruluşla randevu</p></div>
        </div>
        {missing.length > 0 && <section className="card p-4"><p className="font-semibold">Bugün kontrolü girilmemiş</p><div className="mt-2 flex flex-wrap gap-1.5">{missing.map((a: any) => <Link key={a.id} href={`/app/equipment/inspections/new?asset=${a.id}`} className="pill border-warn/60 text-warn hover:bg-surface-2">{a.code} · {L.pj[a.project_id]?.job_no}</Link>)}</div></section>}
        <div className="flex flex-wrap gap-1.5">{[['ALL', 'Tümü'], ...Object.entries(INSP_KIND), ['FAIL', 'Yalnız RET']].map(([x, l]) => <Link key={x} href={`?k=${x}`} className={k === x ? 'btn-gold !py-1.5' : 'btn-ghost !py-1.5'}>{l}</Link>)}</div>
        {rows.length ? <div className="overflow-x-auto rounded-xl border border-border"><table className="w-full min-w-[960px] text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{['No', 'Tarih', 'Ekipman', 'Tür', 'Kontrol eden', 'Sonuç', 'Uygun olmayan', 'Rapor · sonraki', 'İş emri'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>{rows.slice(0, 250).map((i: any) => (
            <tr key={i.id} className="border-t border-border/70"><td className="px-3 py-1.5 font-mono">{i.number}</td><td className="px-3 py-1.5">{i.insp_date}</td><td className="px-3 py-1.5"><Link className="text-gold" href={`/app/equipment/assets/${AA[i.asset_id]?.code}?tab=insp`}>{AA[i.asset_id]?.code}</Link></td>
              <td className="px-3 py-1.5">{INSP_KIND[i.kind]}</td><td className="px-3 py-1.5">{i.inspector}{i.company ? ` · ${i.company}` : ''}</td><td className="px-3 py-1.5"><Pill p={pill(INSP_RESULT, i.result)} /></td>
              <td className="px-3 py-1.5">{(i.items ?? []).filter((x: any) => !x.ok).map((x: any) => x.item).join(', ') || '—'}</td><td className="px-3 py-1.5">{i.report_no ?? '—'}{i.next_due ? ` · ${i.next_due}` : ''}</td>
              <td className="px-3 py-1.5">{i.work_order_id ? <span className="text-danger">açıldı</span> : '—'}</td></tr>))}</tbody></table></div> : <Empty t="Kayıt yok." />}
      </div>
    </div>
  );
}
