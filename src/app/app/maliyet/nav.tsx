import Link from 'next/link';
import type { ReactNode } from 'react';

const L: [string, string][] = [
  ['/app/maliyet/genel', 'Genel bakış'], ['/app/maliyet', 'Maliyet raporu'], ['/app/maliyet/butce', 'Bütçe'], ['/app/maliyet/tahmin', 'Tahmin'],
  ['/app/maliyet/degisiklik', 'Değişiklikler'], ['/app/maliyet/sozlesmeler', 'Sözleşmeler'], ['/app/maliyet/isveren-hakedis', 'İşveren hakedişi'],
  ['/app/maliyet/hakedis', 'Taşeron hakedişi'], ['/app/maliyet/faturalar', "Faturalar · 3'lü eşleşme"], ['/app/maliyet/odemeler', 'Ödemeler'], ['/app/maliyet/dogrudan', 'Doğrudan maliyet'],
  ['/app/maliyet/cvr', 'CVR · dönem'], ['/app/maliyet/nakit', 'Nakit akışı'],
];
/** Maliyet modülü alt gezinmesi: alt çizgili sekme, telefonda yatay kayar. Proje seçimi (?p=) sekmeler arasında korunur. */
export function CostNav({ at, p, pb, kur }: { at: string; p?: string; pb?: string; kur?: string }) {
  const q = (h: string) => { const u = new URLSearchParams(); if (p) u.set('p', p); if (pb && pb !== 'proje') u.set('pb', pb); if (kur) u.set('kur', kur); const s = u.toString(); return s ? `${h}?${s}` : h; };
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-border px-4 sm:px-6">
      {L.map(([h, l]) => <Link key={h} href={q(h)} className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-[13px] transition ${at === h ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}
    </nav>
  );
}

/** Proje seçici + sayfaya özel süzgeçler (GET formu). */
export type CurSel = { cur: string; projectCur: string; companyCur: string; pb: string; kur?: string };
export function ProjectBar({ projects, pid, children, keep, cur }: { projects: { id: string; job_no: string; name: string }[]; pid: string; children?: ReactNode; keep?: Record<string, string | undefined>; cur?: CurSel }) {
  return (
    <form className="flex flex-wrap items-center gap-2">
      <select name="p" defaultValue={pid} className="input !w-72">{projects.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
      {cur && <select name="pb" defaultValue={cur.pb} className="input !w-52" title="Raporlama para birimi (C-17)"><option value="proje">Proje PB · {cur.projectCur}</option><option value="firma">Firma raporlama · {cur.companyCur}</option><option value="TRY">TRY</option></select>}
      {cur?.kur && <select name="kur" defaultValue={cur.kur} className="input !w-52" title="Kapalı dönem ve aylık görüntü rakamlarının çevrileceği kur (C-20)"><option value="guncel">Geçmiş dönem · bugünkü kur</option><option value="donem">Geçmiş dönem · dönem sonu kuru</option></select>}
      {Object.entries(keep ?? {}).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
      {children}
      <button className="btn-ghost">Göster</button>
    </form>
  );
}

/** "Bu ekran ne işe yarar?" açılırı (U-12). */
export function Help({ children }: { children: ReactNode }) {
  return (
    <details className="text-[12px] text-muted">
      <summary className="cursor-pointer select-none hover:text-ink">Bu ekran ne işe yarar?</summary>
      <div className="mt-2 max-w-4xl space-y-1.5 rounded-xl border border-border bg-surface-2/50 p-3 leading-relaxed">{children}</div>
    </details>
  );
}

export const N0 = (v?: number | null) => (v === null || v === undefined || !isFinite(v) ? '—' : Math.round(v).toLocaleString('tr-TR'));
export const Nz = (v?: number | null) => (!v || Math.abs(v) < 0.5 ? '—' : N0(v));
export const P0 = (v?: number | null) => (v === null || v === undefined || !isFinite(v) ? '—' : `%${(v * 100).toLocaleString('tr-TR', { maximumFractionDigits: 0 })}`);
