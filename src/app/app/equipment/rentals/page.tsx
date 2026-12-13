import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { BASIS, RENTAL_STATUS, addDays, daysBetween, isIdle, money, pill, today } from '@/lib/equipment';
import { Field, Flash, Head, NotInstalled, Pill, lookups, pjName } from '../ui';
import { addRental, offHire } from '../actions';

export const dynamic = 'force-dynamic';

/**
 * Dış kiralama (on-hire / off-hire). Kira, Procurement'taki MR → RFQ → PO zincirinden doğar (P-01, P-03); burada süre, asgari kiralama ve atıllık izlenir.
 * En sık kayıp: işi biten kiralık ekipmanın iade edilmeden beklemesi. Atıl ve iade tarihi geçen kiralar kırmızı görünür.
 */
export default async function Rentals({ searchParams: sp }: { searchParams: { ok?: string; err?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const t = today();
  const [rn, us, as] = await Promise.all([
    supabase.from('eq_rentals').select('*').order('on_hire', { ascending: false }),
    supabase.from('eq_usage').select('asset_id, work_date, work_hours').gte('work_date', addDays(t, -10)),
    supabase.from('eq_assets').select('id, code'),
  ]);
  const by: Record<string, any[]> = {};
  for (const u of us.data ?? []) (by[u.asset_id] ??= []).push(u);
  const A = Object.fromEntries((as.data ?? []).map((a: any) => [a.id, a]));
  const live = (rn.data ?? []).filter((r: any) => ['ON_HIRE', 'OFF_HIRE_REQ'].includes(r.status));
  const perDay = (r: any) => Number(r.rate) / ({ HOUR: 1 / 10, DAY: 1, WEEK: 7, MONTH: 30 } as any)[r.rate_basis];
  const accrued = live.reduce((s: number, r: any) => s + (r.on_hire ? Math.max(r.min_days, daysBetween(r.on_hire, t)) * perDay(r) : 0), 0);
  const monthly = live.reduce((s: number, r: any) => s + perDay(r) * 30, 0);
  return (
    <div className="min-w-0">
      <Head kicker="dış kiralama" title="Kiralık ekipman" sub="Kiralık ekipman da filoda bir karttır: belge kilidi, kullanım ve iç kira ona da uygulanır. Projeye yansıyan oran = kira bedeli + ek oran.">
        <Link href="/app/requisitions/new" className="btn-ghost">Kiralama MR'ı aç</Link>
      </Head>
      <Flash sp={sp} />
      <div className="grid gap-6 p-4 sm:p-6 xl:grid-cols-[1fr_340px]">
        <section className="min-w-0 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="card p-4"><p className="kicker">Kirada</p><p className="mt-1 text-2xl font-semibold">{live.length}</p></div>
            <div className="card p-4"><p className="kicker">Aylık kira yükü</p><p className="mt-1 text-2xl font-semibold">{money(monthly)}</p></div>
            <div className="card p-4"><p className="kicker">Bugüne tahakkuk (tahmini)</p><p className="mt-1 text-2xl font-semibold">{money(accrued)}</p></div>
          </div>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[1100px] text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{['No', 'Ekipman', 'Kiralayan', 'Proje', 'MR · PO', 'Oran', 'Başlangıç', 'Planlanan iade', 'Gün', 'Kullanım 7 g', 'Durum', ''].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{(rn.data ?? []).map((r: any) => {
                const days = r.on_hire ? daysBetween(r.on_hire, r.off_hire ?? t) : 0;
                const late = r.status === 'ON_HIRE' && r.planned_off_hire && r.planned_off_hire < t;
                const idle = r.asset_id && r.status === 'ON_HIRE' && isIdle(by[r.asset_id] ?? []);
                return (
                  <tr key={r.id} className={`border-t border-border/70 ${late || idle ? 'bg-danger/5' : ''}`}>
                    <td className="px-3 py-2 font-mono">{r.number}</td><td className="px-3 py-2">{r.asset_id ? <Link className="text-gold" href={`/app/equipment/assets/${A[r.asset_id]?.code}`}>{A[r.asset_id]?.code}</Link> : '—'} {r.description}{r.wet ? <span className="text-muted"> · operatörlü</span> : ''}</td>
                    <td className="px-3 py-2">{L.vn[r.vendor_id] ?? '—'}</td><td className="px-3 py-2">{pjName(L.pj[r.project_id])}</td><td className="px-3 py-2">{r.mr_code ?? '—'}<div className="text-muted">{r.po_code ?? 'PO yok'}</div></td>
                    <td className="px-3 py-2">{money(r.rate, r.currency)} / {BASIS[r.rate_basis]}{Number(r.markup_pct) ? <div className="text-muted">+%{r.markup_pct} iç</div> : null}</td>
                    <td className="px-3 py-2">{r.on_hire ?? '—'}</td><td className={`px-3 py-2 ${late ? 'font-semibold text-danger' : ''}`}>{r.planned_off_hire ?? '—'}</td>
                    <td className="px-3 py-2">{days}{r.min_days ? <span className="text-muted"> / asg. {r.min_days}</span> : ''}</td>
                    <td className={`px-3 py-2 ${idle ? 'font-semibold text-danger' : ''}`}>{idle ? 'atıl · iade et' : r.asset_id ? `${Math.round((by[r.asset_id] ?? []).filter((x: any) => x.work_date >= addDays(t, -7)).reduce((s: number, x: any) => s + Number(x.work_hours), 0))} sa` : '—'}</td>
                    <td className="px-3 py-2"><Pill p={pill(RENTAL_STATUS, r.status)} /></td>
                    <td className="px-3 py-2">{r.status === 'ON_HIRE' && <form action={offHire.bind(null, r.id)}><input type="hidden" name="status" value="OFF_HIRE_REQ" /><button className="text-[12px] text-gold">İade iste</button></form>}
                      {['ON_HIRE', 'OFF_HIRE_REQ'].includes(r.status) && <form action={offHire.bind(null, r.id)}><input type="hidden" name="status" value="OFF_HIRED" /><button className="text-[12px] text-gold">İade edildi</button></form>}</td>
                  </tr>);
              })}</tbody></table>
          </div>
        </section>
        <form action={addRental} className="card h-fit space-y-2 p-4">
          <p className="font-semibold">Kiralama kaydı</p>
          <Field l="Kiralayan"><select name="vendor_id" className="input">{L.vendors.filter((v: any) => v.vendor_type !== 'subcontractor').map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
          <Field l="Proje"><select name="project_id" className="input">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{pjName(p)}</option>)}</select></Field>
          <Field l="Sınıf"><select name="class_code" className="input">{L.classes.map((c: any) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></Field>
          <Field l="Tanım"><input name="description" required className="input" placeholder="Paletli ekskavatör 45 t" /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field l="MR kodu"><input name="mr_code" className="input" /></Field><Field l="PO kodu"><input name="po_code" className="input" /></Field>
            <Field l="Esas"><select name="rate_basis" className="input" defaultValue="MONTH">{['HOUR', 'DAY', 'WEEK', 'MONTH'].map((k) => <option key={k} value={k}>{BASIS[k]}</option>)}</select></Field><Field l="Bedel"><input name="rate" className="input" /></Field>
            <Field l="Asgari gün"><input name="min_days" className="input" defaultValue={0} /></Field><Field l="İç ek oran %"><input name="markup_pct" className="input" defaultValue={5} /></Field>
            <Field l="Başlangıç"><DateField name="on_hire" className="input" /></Field><Field l="Planlanan iade"><DateField name="planned_off_hire" className="input" /></Field>
            <Field l="Seri no"><input name="serial_no" className="input" /></Field><Field l="Plaka"><input name="plate" className="input" /></Field>
          </div>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="wet" /> Operatörlü (wet)</label>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="make_asset" defaultChecked /> Filoya ekipman kartı aç</label>
          <button className="btn-gold w-full">Kaydet</button>
        </form>
      </div>
    </div>
  );
}
