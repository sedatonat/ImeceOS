import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { TOOL_STATUS, addDays, pill, today } from '@/lib/equipment';
import { Field, Flash, Head, NotInstalled, Pill, lookups } from '../ui';
import { checkoutTool, returnTool } from '../actions';

export const dynamic = 'force-dynamic';

/** Küçük alet ve ölçüm cihazı zimmeti (Hilti ON!Track / ToolWatch): kime, hangi projeye, ne zaman dönecek. Kalibrasyonu geçmiş alet zimmetlenemez. */
export default async function Tools({ searchParams: sp }: { searchParams: { ok?: string; err?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const t = today();
  const toolCls = L.classes.filter((c: any) => c.grp === 'TOOL').map((c: any) => c.code);
  const [as, co, cp] = await Promise.all([
    supabase.from('eq_assets').select('id, code, name, class_code, status, project_id').in('class_code', toolCls.length ? toolCls : ['-']).neq('status', 'DISPOSED').order('code'),
    supabase.from('eq_tool_checkouts').select('*').order('out_at', { ascending: false }).limit(300),
    supabase.from('eq_asset_compliance').select('asset_id, locked, expiring'),
  ]);
  const comp = Object.fromEntries((cp.data ?? []).map((c: any) => [c.asset_id, c]));
  const out = (co.data ?? []).filter((x: any) => x.status === 'OUT');
  const outIds = new Set(out.map((x: any) => x.asset_id));
  const A = Object.fromEntries((as.data ?? []).map((a: any) => [a.id, a]));
  return (
    <div className="min-w-0">
      <Head kicker="küçük alet · zimmet" title="Alet zimmeti" sub="QR ya da kodla alet seçilir, kişiye / taşerona / projeye zimmetlenir. İade tarihi geçen satır kırmızıdır; hasarlı iade bakım iş emri açar, kayıp alet filodan düşer." />
      <Flash sp={sp} />
      <div className="grid gap-6 p-4 sm:p-6 xl:grid-cols-[1fr_340px]">
        <section className="min-w-0 space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="card p-4"><p className="kicker">Alet</p><p className="mt-1 text-2xl font-semibold">{(as.data ?? []).length}</p></div>
            <div className="card p-4"><p className="kicker">Zimmette</p><p className="mt-1 text-2xl font-semibold">{out.length}</p></div>
            <div className="card p-4"><p className="kicker">İadesi geçmiş</p><p className="mt-1 text-2xl font-semibold text-danger">{out.filter((x: any) => x.due_back && x.due_back < t).length}</p></div>
            <div className="card p-4"><p className="kicker">Kalibrasyon kilidi</p><p className="mt-1 text-2xl font-semibold text-warn">{(as.data ?? []).filter((a: any) => comp[a.id]?.locked).length}</p></div>
          </div>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[900px] text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{['Alet', 'Kime', 'Proje', 'Çıkış', 'İade tarihi', 'Durum', 'İade al'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{(co.data ?? []).map((x: any) => (
                <tr key={x.id} className="border-t border-border/70"><td className="px-3 py-2"><Link className="font-mono text-gold" href={`/app/equipment/assets/${A[x.asset_id]?.code}`}>{A[x.asset_id]?.code}</Link> {A[x.asset_id]?.name}</td>
                  <td className="px-3 py-2">{x.to_name} <span className="text-muted">({x.to_kind === 'PERSON' ? 'kişi' : x.to_kind === 'VENDOR' ? 'taşeron' : 'proje'})</span></td><td className="px-3 py-2">{L.pj[x.project_id]?.job_no ?? '—'}</td>
                  <td className="px-3 py-2">{String(x.out_at).slice(0, 10)}</td><td className={`px-3 py-2 ${x.status === 'OUT' && x.due_back && x.due_back < t ? 'font-semibold text-danger' : ''}`}>{x.due_back ?? '—'}</td>
                  <td className="px-3 py-2"><Pill p={pill(TOOL_STATUS, x.status)} />{x.back_condition && <span className="ms-1 text-muted">{x.back_condition}</span>}</td>
                  <td className="px-3 py-2">{x.status === 'OUT' && <form action={returnTool.bind(null, x.id)} className="flex gap-1"><select name="status" className="input !py-1 text-[12px]"><option value="RETURNED">Sağlam</option><option value="DAMAGED">Hasarlı</option><option value="LOST">Kayıp</option></select><input name="back_condition" placeholder="durum" className="input !w-28 !py-1 text-[12px]" /><button className="text-[12px] text-gold">Al</button></form>}</td></tr>))}</tbody></table>
          </div>
        </section>
        <form action={checkoutTool} className="card h-fit space-y-2 p-4">
          <p className="font-semibold">Zimmetle</p>
          <Field l="Alet"><select name="asset_id" required className="input">{(as.data ?? []).filter((a: any) => !outIds.has(a.id)).map((a: any) => <option key={a.id} value={a.id} disabled={comp[a.id]?.locked}>{a.code} · {a.name}{comp[a.id]?.locked ? ' · KALİBRASYON / BELGE YOK' : comp[a.id]?.expiring ? ' · kalibrasyon yaklaşıyor' : ''}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-2"><Field l="Kime"><select name="to_kind" className="input"><option value="PERSON">Kişi</option><option value="VENDOR">Taşeron</option><option value="PROJECT">Proje / ekip</option></select></Field><Field l="İade tarihi"><DateField name="due_back" defaultValue={addDays(t, 14)} className="input" /></Field></div>
          <Field l="Ad"><input name="to_name" required className="input" placeholder="Usta başı Ramazan K." /></Field>
          <Field l="Proje"><select name="project_id" className="input">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
          <Field l="Çıkış durumu"><input name="out_condition" defaultValue="İyi" className="input" /></Field>
          <button className="btn-gold w-full">Zimmetle</button>
        </form>
      </div>
    </div>
  );
}
