import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { normName, similarity } from '@/lib/vendors';
import { requestMerge, decideMerge } from '../actions';

/** Mükerrer tedarikçi tespiti: aynı vergi no, benzer ad (Kiril–Latin ve şirket türü eki temizlenerek). Birleştirme talep → onay; eski kimlik yeniye yönlenir. */
export default async function Mukerrer() {
  const { supabase } = await requireActive();
  const [{ data: vs }, { data: req }] = await Promise.all([supabase.from('vendors').select('id, name, tax_no, country, status, created_at').not('status', 'in', '(merged,candidate)').order('name'), supabase.from('vendor_merges').select('*, f:from_id(name), t:to_id(name)').order('requested_at', { ascending: false })]);
  const L = vs ?? [];
  const pairs: { a: any; b: any; why: string; s: number }[] = [];
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const a = L[i], b = L[j];
    if (a.tax_no && a.tax_no === b.tax_no) { pairs.push({ a, b, why: 'Aynı vergi no', s: 1 }); continue; }
    const s = similarity(a.name, b.name);
    if (s >= 0.8) pairs.push({ a, b, why: normName(a.name) === normName(b.name) ? 'Aynı ad (ek/alfabe farkı)' : `Benzer ad · %${Math.round(s * 100)}`, s });
  }
  pairs.sort((x, y) => y.s - x.s);
  return (
    <div>
      <PageHead title="Mükerrer tedarikçi kontrolü" kicker="Vergi no · ad benzerliği · Kiril–Latin · birleştirme talebi ve onayı (görevler ayrılığı)"><Link href="/app/tedarikciler" className="btn-ghost">Liste</Link></PageHead>
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-2">
        <section className="card p-3"><p className="mb-2 font-semibold">Olası mükerrer çiftler · {pairs.length}</p>
          <table className="tbl"><thead><tr><th>Kayıt A</th><th>Kayıt B</th><th>Neden</th><th>Birleştir (A → B)</th></tr></thead>
            <tbody>{pairs.slice(0, 100).map((p, i) => <tr key={i}><td><Link href={`/app/tedarikciler/${p.a.id}`} className="text-gold">{p.a.name}</Link><p className="font-mono text-[11px] text-muted">{p.a.tax_no}</p></td><td><Link href={`/app/tedarikciler/${p.b.id}`} className="text-gold">{p.b.name}</Link><p className="font-mono text-[11px] text-muted">{p.b.tax_no}</p></td><td className="text-[12px]">{p.why}</td>
              <td><form action={requestMerge} className="flex gap-1"><input type="hidden" name="from_id" value={p.a.id} /><input type="hidden" name="to_id" value={p.b.id} /><input type="hidden" name="reason" value={p.why} /><button className="text-[12px] text-gold">A → B</button></form><form action={requestMerge}><input type="hidden" name="from_id" value={p.b.id} /><input type="hidden" name="to_id" value={p.a.id} /><input type="hidden" name="reason" value={p.why} /><button className="text-[12px] text-gold">B → A</button></form></td></tr>)}</tbody></table>
          {!pairs.length && <p className="p-2 text-sm text-ok">Olası mükerrer kayıt bulunmadı.</p>}
          <form action={requestMerge} className="mt-3 grid gap-2 border-t border-border pt-3 sm:grid-cols-4"><p className="text-[12px] text-muted sm:col-span-4">Elle birleştirme talebi</p>
            <select name="from_id" className="input"><option value="">Eski kayıt…</option>{L.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
            <select name="to_id" className="input"><option value="">Kalacak kayıt…</option>{L.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
            <input name="reason" placeholder="Gerekçe" className="input" /><button className="btn-gold">Talep et</button></form>
        </section>
        <section className="card p-3"><p className="mb-2 font-semibold">Birleştirme talepleri</p>
          <table className="tbl"><thead><tr><th>Eski → kalacak</th><th>Gerekçe</th><th>Durum</th><th></th></tr></thead>
            <tbody>{(req ?? []).map((r: any) => <tr key={r.id}><td className="text-[12px]">{r.f?.name} → <b>{r.t?.name}</b></td><td className="text-[12px]">{r.reason}</td><td className="text-[12px]">{({ requested: 'onay bekliyor', done: 'birleştirildi', rejected: 'reddedildi' } as any)[r.status]}<p className="text-[10px] text-muted">{fmtDateTime(r.decided_at ?? r.requested_at)}{r.moved ? ` · ${Object.values(r.moved as Record<string, number>).reduce((a, b) => a + b, 0)} kayıt taşındı` : ''}</p></td>
              <td>{r.status === 'requested' && <div className="flex gap-2">{['done', 'rejected'].map((t) => <form key={t} action={decideMerge}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value={t} /><button className={`text-[12px] ${t === 'done' ? 'text-ok' : 'text-danger'}`}>{t === 'done' ? 'Onayla ve birleştir' : 'Reddet'}</button></form>)}</div>}</td></tr>)}</tbody></table>
          {!req?.length && <p className="p-2 text-[12px] text-muted">Talep yok.</p>}
        </section>
      </div>
    </div>
  );
}
