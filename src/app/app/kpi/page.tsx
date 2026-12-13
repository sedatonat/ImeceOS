import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtNum, fmtDateTime } from '@/lib/format';
import { computeKpis, pct } from '@/lib/kpi';
import { freezeMonth, addKpiNote, decideKpiNote } from './actions';

const REASONS: [string, string][] = [['client', 'İşveren dayatması / atanmış tedarikçi'], ['sanction', 'Yaptırım'], ['maf', 'Onaylı ürün (MAF), alternatif yok'], ['urgent', 'Acil alım'], ['dominant', 'Pazarda tek / baskın tedarikçi'], ['registration', 'Üretici proje kaydı'], ['price', 'Fiyat farkı / bütçe'], ['data', 'Veri hatası'], ['other', 'Diğer']];
const N = (v: number | null, d = 1) => (v === null ? '—' : `${fmtNum(v, d)}%`);
const M = (v: number) => (Math.abs(v) >= 1e6 ? `${fmtNum(v / 1e6, 1)} Mn` : fmtNum(v, 0));

/** KPI merkezi: canlı skor (adet ve tutar ağırlıklı yan yana), bileşik skor, ay sonu dondurma ve fark, katkı listesi, "düzelirse" simülasyonu, itiraz/açıklama. */
export default async function Kpi({ searchParams }: { searchParams: { p?: string; ay?: string; k?: string } }) {
  const { supabase, profile } = await requireActive();
  const { data: projects } = await supabase.from('projects').select('id, job_no, name').order('job_no');
  const prj = projects?.find((p) => p.id === searchParams.p) ?? projects?.[0];
  if (!prj) return <div className="p-4 sm:p-6 text-sm text-muted">Proje yok.</div>;
  const months: string[] = []; const d0 = new Date(); d0.setDate(1);
  for (let i = 0; i < 12; i++) { const d = new Date(d0); d.setMonth(d0.getMonth() - i); months.push(d.toISOString().slice(0, 7)); }
  const period = searchParams.ay ?? 'all';
  const [{ data: defs }, k, { data: snaps }, { data: notes }] = await Promise.all([
    supabase.from('kpi_definitions').select('*').eq('active', true).order('weight', { ascending: false }),
    computeKpis(supabase, prj.id, prj.job_no, period),
    supabase.from('kpi_snapshots').select('*').eq('project_id', prj.id).eq('period', period),
    supabase.from('kpi_notes').select('*').eq('project_id', prj.id).eq('period', period).order('created_at', { ascending: false }),
  ]);
  const score = (code: string, w: string) => { const r = k[code]; if (!r) return null; const c = pct(r.num_count, r.den_count), a = pct(r.num_amount, r.den_amount); return w === 'count' ? c : w === 'amount' ? a : c === null ? a : a === null ? c : (c + a) / 2; };
  const inverse = (code: string) => ['TRACE', 'IMPOSED', 'URG'].includes(code);
  const rows = (defs ?? []).map((d) => { const s = score(d.code, d.weighting); const snap = snaps?.find((x) => x.kpi_code === d.code); const ss = snap ? (d.weighting === 'count' ? pct(Number(snap.num_count), Number(snap.den_count)) : d.weighting === 'amount' ? pct(Number(snap.num_amount), Number(snap.den_amount)) : ((pct(Number(snap.num_count), Number(snap.den_count)) ?? 0) + (pct(Number(snap.num_amount), Number(snap.den_amount)) ?? 0)) / 2) : null; return { d, s, ss, r: k[d.code] }; });
  const scored = rows.filter((x) => x.s !== null);
  const W = scored.reduce((a, x) => a + Number(x.d.weight), 0);
  const composite = W ? scored.reduce((a, x) => a + (x.s as number) * Number(x.d.weight), 0) / W : null;
  const sel = rows.find((x) => x.d.code === searchParams.k) ?? rows[0];
  const bad = (sel?.r?.items ?? []).filter((i) => !i.ok).sort((a, b) => b.amount - a.amount);
  const frozenAt = snaps?.[0]?.frozen_at;
  const changedSince = frozenAt && sel ? (sel.r?.items ?? []).filter((i) => { const f = ((snaps?.find((x) => x.kpi_code === sel.d.code)?.detail as any[]) ?? []).find((y) => y.id === i.ref_id); return !f || f.ok !== i.ok || Math.abs(f.a - Math.round(i.amount)) > 1; }) : [];
  const qs = (o: Record<string, string>) => '?' + new URLSearchParams({ p: prj.id, ay: period, ...(sel ? { k: sel.d.code } : {}), ...o }).toString();
  const color = (s: number | null, t: number | null) => (s === null ? 'text-muted' : t === null ? '' : s >= t ? 'text-ok' : s >= t - 10 ? 'text-warn' : 'text-danger');

  return (
    <div>
      <PageHead title="KPI merkezi" kicker="Tek skor motoru · adet ve tutar ağırlıklı · ay sonu dondurma · katkı ve simülasyon · itiraz penceresi">
        <Link href="/app/kpi/glossary" className="btn-ghost">KPI sözlüğü</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <form className="flex flex-wrap items-center gap-2">
          <select name="p" defaultValue={prj.id} className="input !w-72">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
          <select name="ay" defaultValue={period} className="input !w-44"><option value="all">Proje başından</option>{months.map((m) => <option key={m} value={m}>{m}</option>)}</select>
          <button className="btn-ghost">Göster</button>
        </form>
        {period !== 'all' && <form action={freezeMonth} className="flex items-center gap-2"><input type="hidden" name="project_id" value={prj.id} /><input type="hidden" name="period" value={period} /><button className="btn-gold">{frozenAt ? 'Yeniden dondur' : `${period} ayını dondur`}</button><span className="text-[11px] text-muted">Dondurulan değerler bülten ve sıralamada kullanılır; sonradan değişen kayıtlar ayrıca listelenir.</span></form>}
        <div className="grid gap-3 md:grid-cols-[220px_1fr]">
          <div className="card flex flex-col items-center justify-center p-4 text-center">
            <p className="kicker">Bileşik KPI skoru</p><p className={`mt-1 font-mono text-[40px] font-semibold ${composite === null ? 'text-muted' : composite >= 80 ? 'text-ok' : composite >= 65 ? 'text-warn' : 'text-danger'}`}>{composite === null ? '—' : fmtNum(composite, 1)}</p>
            <p className="text-[11px] text-muted">{scored.length} kriter · ağırlıklı ortalama</p>
            <p className="mt-2 text-[11px] text-muted">{frozenAt ? `Dondurulmuş: ${fmtDateTime(frozenAt)}` : period === 'all' ? 'Canlı (dondurulmaz)' : 'Bu ay henüz dondurulmadı'}</p>
          </div>
          <div className="card overflow-x-auto p-2">
            <table className="tbl"><thead><tr><th>Kriter</th><th className="text-end">Adet ağırlıklı</th><th className="text-end">Tutar ağırlıklı</th><th className="text-end">Skor</th><th className="text-end">Hedef</th><th className="text-end">Dondurulan</th><th className="text-end">Fark</th><th className="text-end">Ağırlık</th></tr></thead>
              <tbody>{rows.map(({ d, s, ss, r }) => (
                <tr key={d.code} className={sel?.d.code === d.code ? 'bg-surface-2' : ''}>
                  <td><Link href={qs({ k: d.code })} className="text-gold">{d.name}</Link> <span className="font-mono text-[10px] text-muted">{d.code} · v{d.version}</span>{d.overlap_note && <span className="ms-1 text-[10px] text-warn" title={d.overlap_note}>⚠ çakışma</span>}</td>
                  <td className="text-end font-mono">{r ? `${N(pct(r.num_count, r.den_count))}` : '—'} <span className="text-[10px] text-muted">{r ? `${fmtNum(r.num_count, 0)}/${r.den_count}` : ''}</span></td>
                  <td className="text-end font-mono">{r ? N(pct(r.num_amount, r.den_amount)) : '—'}</td>
                  <td className={`text-end font-mono font-semibold ${color(s, d.target_pct)}`}>{N(s)}</td>
                  <td className="text-end font-mono text-muted">{d.target_pct ? `${fmtNum(d.target_pct, 0)}%` : '—'}</td>
                  <td className="text-end font-mono text-muted">{N(ss)}</td>
                  <td className={`text-end font-mono ${s !== null && ss !== null && Math.abs(s - ss) > 0.05 ? 'text-warn' : 'text-muted'}`}>{s !== null && ss !== null ? `${s - ss > 0 ? '+' : ''}${fmtNum(s - ss, 1)}` : '—'}</td>
                  <td className="text-end font-mono">{fmtNum(d.weight, 1)}</td></tr>))}</tbody></table>
            <p className="p-2 text-[11px] text-muted">Tutar ağırlıklı skorda tek büyük alım onlarca küçük alımı ezebilir; bu yüzden ikisi yan yana. "Ters" kriterlerde (izlenebilirlik, dayatılmış onay, acil talep) yüksek skor iyidir.</p>
          </div>
        </div>
        {sel && (
          <div className="grid gap-3 lg:grid-cols-2">
            <section className="card p-4">
              <p className="kicker">{sel.d.code} · {sel.d.family}</p><p className="text-lg font-semibold">{sel.d.name}</p>
              <p className="mt-1 text-[13px]">{sel.d.formula}</p><p className="mt-1 text-[11px] text-muted">Kaynak: {sel.d.source}{sel.d.overlap_note ? ` · Çakışma: ${sel.d.overlap_note}` : ''}</p>
              <p className="mt-3 font-semibold">Skoru düşüren kayıtlar · düzelirse ne olur?</p>
              <table className="tbl mt-1"><thead><tr><th>Kayıt</th><th>Neden</th><th className="text-end">Tutar</th><th className="text-end">Düzelirse</th><th></th></tr></thead>
                <tbody>{bad.slice(0, 15).map((i) => { const r = sel.r!; const ifC = pct(r.num_count + 1, r.den_count), ifA = pct(r.num_amount + i.amount, r.den_amount); return (
                  <tr key={i.ref_id + i.label}><td><Link href={i.href} className="font-mono text-[12px] text-gold">{i.label}</Link><p className="max-w-[220px] truncate text-[11px] text-muted">{i.sub}</p></td><td className="text-[12px]">{i.why}</td><td className="text-end font-mono">{M(i.amount)}</td>
                    <td className="text-end font-mono text-[12px] text-ok">{N(ifC)} / {N(ifA)}</td>
                    <td><details><summary className="cursor-pointer text-[11px] text-gold">açıkla</summary>
                      <form action={addKpiNote} className="mt-1 w-64 space-y-1"><input type="hidden" name="project_id" value={prj.id} /><input type="hidden" name="period" value={period} /><input type="hidden" name="kpi_code" value={sel.d.code} /><input type="hidden" name="ref_type" value={i.ref_type} /><input type="hidden" name="ref_id" value={i.ref_id} /><input type="hidden" name="ref_label" value={i.label} />
                        <select name="kind" className="input !py-1 text-[12px]"><option value="explanation">Açıklama</option><option value="dispute">İtiraz (skordan çıkarılsın)</option></select>
                        <select name="reason_code" className="input !py-1 text-[12px]">{REASONS.map(([k2, l]) => <option key={k2} value={k2}>{l}</option>)}</select>
                        <textarea name="body" required className="input !py-1 text-[12px]" placeholder="Not" /><button className="btn-gold !py-1 text-[12px]">Kaydet</button></form></details></td></tr>); })}</tbody></table>
              {!bad.length && <p className="text-sm text-ok">Bu kriterde skoru düşüren kayıt yok.</p>}
            </section>
            <section className="space-y-3">
              {frozenAt && <div className="card p-4"><p className="font-semibold">Dondurmadan sonra değişen kayıtlar · {changedSince.length}</p><p className="text-[11px] text-muted">Geç gelen onay, fatura bağı veya düzeltme skoru değiştirdiyse burada görünür; bülten dondurulan değerle çıkar.</p>
                <ul className="mt-2 text-[12px]">{changedSince.slice(0, 10).map((i) => <li key={i.ref_id} className="flex justify-between border-b border-border/60 py-1"><Link href={i.href} className="font-mono text-gold">{i.label}</Link><span className={i.ok ? 'text-ok' : 'text-danger'}>{i.ok ? 'artık uygun' : 'artık uygun değil'}</span></li>)}</ul></div>}
              <div className="card p-4"><p className="font-semibold">Açıklamalar ve itirazlar · {notes?.length ?? 0}</p>
                <ul className="mt-2 space-y-2 text-[12px]">{(notes ?? []).map((n) => (
                  <li key={n.id} className="rounded-lg border border-border p-2"><div className="flex items-center gap-2"><span className="font-mono text-gold">{n.kpi_code}</span><b>{n.ref_label}</b><span className="text-muted">· {REASONS.find((r) => r[0] === n.reason_code)?.[1]}</span><span className={`ms-auto pill ${n.status === 'accepted' ? 'border-ok text-ok' : n.status === 'rejected' ? 'border-danger text-danger' : 'border-border text-muted'}`}>{n.kind === 'dispute' ? 'itiraz' : 'açıklama'} · {({ open: 'açık', accepted: 'kabul', rejected: 'ret' } as any)[n.status]}</span></div>
                    <p className="mt-1">{n.body}</p>
                    {n.status === 'open' && ['admin', 'manager'].includes(profile.role) && <div className="mt-1 flex gap-2">{['accepted', 'rejected'].map((t) => <form key={t} action={decideKpiNote}><input type="hidden" name="id" value={n.id} /><input type="hidden" name="to" value={t} /><button className="text-[11px] text-gold">{t === 'accepted' ? 'Kabul et' : 'Reddet'}</button></form>)}</div>}</li>))}</ul>
                {!notes?.length && <p className="text-[12px] text-muted">Bu dönem için not yok.</p>}</div>
            </section>
          </div>)}
      </div>
    </div>
  );
}
