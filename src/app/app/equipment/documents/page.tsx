import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { DOC_STATE, DOC_TYPE, STATUS, pill } from '@/lib/equipment';
import { Empty, Field, Flash, Head, NotInstalled, Pill, lookups } from '../ui';
import { addDocument } from '../actions';

export const dynamic = 'force-dynamic';

/**
 * Ekipman belge kontrolü: ekipman × zorunlu belge matrisi. Eksik ya da süresi geçmiş zorunlu belge ekipmanı kilitler (sevk edilemez).
 * Resmi dağıtım (işverene / müşavire sunum, transmittal, revizyon) DCC'de yapılır; belge DCC kaydına bağlanır.
 */
export default async function Documents({ searchParams: sp }: { searchParams: { f?: string; ok?: string; err?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const [as, ds, cp, od] = await Promise.all([
    supabase.from('eq_assets').select('id, code, name, class_code, status, project_id').neq('status', 'DISPOSED').order('code'),
    supabase.from('eq_doc_status').select('*'),
    supabase.from('eq_asset_compliance').select('*'),
    supabase.from('eq_operators').select('id, name, cert_no, cert_expires, is_active').eq('is_active', true),
  ]);
  const comp = Object.fromEntries((cp.data ?? []).map((c: any) => [c.asset_id, c]));
  const D: Record<string, Record<string, any>> = {};
  for (const d of ds.data ?? []) (D[d.asset_id] ??= {})[d.doc_type] = d;
  const types = Array.from(new Set(L.classes.flatMap((c: any) => c.required_docs ?? []))) as string[];
  const f = sp.f ?? 'all';
  const assets = (as.data ?? []).filter((a: any) => (L.cls[a.class_code]?.required_docs ?? []).length || D[a.id])
    .filter((a: any) => f === 'all' || (f === 'locked' && comp[a.id]?.locked) || (f === 'expiring' && comp[a.id]?.expiring) || (f === 'onsite' && comp[a.id]?.locked && a.status === 'ASSIGNED'));
  const t = new Date().toISOString().slice(0, 10);
  const opsBad = (od.data ?? []).filter((o: any) => o.cert_expires && o.cert_expires < t);
  return (
    <div className="min-w-0">
      <Head kicker="belge kontrolü" title="Belgeler ve uygunluk" sub="Zorunlu belgeler ekipman sınıfında tanımlanır (Ayarlar). Kırmızı hücre ekipmanı kilitler. İşveren mobilizasyon öncesi sertifika isterse belge DCC'den transmittal ile gönderilir.">
        <a href="/api/equipment/export?kind=docs" className="btn-ghost">CSV</a>
        <Link href="/app/dcc/documents/upload" className="btn-ghost">DCC'ye yükle</Link>
      </Head>
      <Flash sp={sp} />
      <div className="grid gap-6 p-4 sm:p-6 xl:grid-cols-[1fr_320px]">
        <section className="min-w-0 space-y-3">
          <div className="flex flex-wrap gap-1.5">{[['all', 'Tümü'], ['locked', `Kilitli · ${(cp.data ?? []).filter((c: any) => c.locked).length}`], ['onsite', 'Kilitli ve sahada'], ['expiring', 'Bitiyor (uyarı süresi)']].map(([k, l]) => <Link key={k} href={`?f=${k}`} className={f === k ? 'btn-gold !py-1.5' : 'btn-ghost !py-1.5'}>{l}</Link>)}</div>
          {assets.length ? <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[980px] text-[11px]">
              <thead className="bg-surface-2 text-start text-muted"><tr><th className="px-3 py-2 font-medium">Ekipman</th><th className="px-3 py-2 font-medium">Durum</th>{types.map((t) => <th key={t} className="px-2 py-2 font-medium">{DOC_TYPE[t]}</th>)}<th className="px-3 py-2 font-medium">Sonuç</th></tr></thead>
              <tbody>{assets.map((a: any) => {
                const req: string[] = L.cls[a.class_code]?.required_docs ?? [];
                return (
                  <tr key={a.id} className="border-t border-border/70">
                    <td className="px-3 py-1.5"><Link className="font-mono text-gold" href={`/app/equipment/assets/${a.code}?tab=docs`}>{a.code}</Link> <span className="text-muted">{a.name}</span></td>
                    <td className="px-3 py-1.5"><Pill p={pill(STATUS as any, a.status) as any} /></td>
                    {types.map((t) => { const d = D[a.id]?.[t]; if (!req.includes(t) && !d) return <td key={t} className="px-2 py-1.5 text-muted">·</td>;
                      const s = d?.state ?? 'MISSING'; return <td key={t} className="px-2 py-1.5"><span className={`pill ${DOC_STATE[s].c}`}>{s === 'MISSING' ? 'yok' : d.expires_on ?? 'süresiz'}</span></td>; })}
                    <td className="px-3 py-1.5">{comp[a.id]?.locked ? <span className="pill border-danger/60 text-danger">Kilitli{comp[a.id]?.last_insp_fail ? ' · RET' : ''}</span> : <span className="pill border-ok/50 text-ok">Uygun</span>}</td>
                  </tr>);
              })}</tbody>
            </table></div> : <Empty t="Süzgece uyan ekipman yok." />}
          <section className="card p-4">
            <p className="font-semibold">Operatör belgeleri</p>
            <p className="mt-1 text-[13px]">{opsBad.length ? <span className="text-danger">{opsBad.length} operatörün belgesi süresi geçmiş: {opsBad.map((o: any) => o.name).join(', ')}. Bu operatörlerle girilen kullanım kaydı uyarı verir.</span> : <span className="text-ok">Tüm aktif operatörlerin belgesi geçerli.</span>} <Link href="/app/equipment/operators" className="text-gold">Operatörler →</Link></p>
          </section>
        </section>
        <form action={addDocument} className="card h-fit space-y-2 p-4">
          <input type="hidden" name="back" value="/app/equipment/documents" />
          <p className="font-semibold">Belge ekle</p>
          <Field l="Ekipman"><select name="asset_id" required className="input">{(as.data ?? []).map((a: any) => <option key={a.id} value={a.id}>{a.code} · {a.name}{comp[a.id]?.locked ? ' · KİLİTLİ' : ''}</option>)}</select></Field>
          <Field l="Tür"><select name="doc_type" className="input">{Object.entries(DOC_TYPE).filter(([k]) => k !== 'OPERATOR_CERT').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-2"><Field l="No"><input name="number" className="input" /></Field><Field l="Veren"><input name="issuer" className="input" /></Field>
            <Field l="Düzenleme"><DateField name="issued_on" className="input" /></Field><Field l="Bitiş"><DateField name="expires_on" className="input" /></Field></div>
          <Field l="Dosya"><input type="file" name="file" accept=".pdf,image/*" className="input" /></Field>
          <button className="btn-gold w-full">Kaydet</button>
        </form>
      </div>
    </div>
  );
}
