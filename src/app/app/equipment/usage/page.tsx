import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { addDays, num, today } from '@/lib/equipment';
import { Empty, Field, Flash, Head, NotInstalled, lookups, pjName } from '../ui';
import { addUsage, addUsageBulk } from '../actions';

export const dynamic = 'force-dynamic';

/** Günlük kullanım: çalışma / bekleme / arıza saati, sayaç, yakıt, operatör. İç kira bu kayıtlardan hesaplanır. */
export default async function Usage({ searchParams: sp }: { searchParams: { p?: string; d?: string; asset?: string; ok?: string; err?: string; warn?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const d = sp.d ?? today();
  const p = sp.p ?? L.projects[0]?.id;
  const [as, us, cp, recent] = await Promise.all([
    supabase.from('eq_assets').select('id, code, name, class_code, hour_meter, project_id, status').eq('project_id', p).in('status', ['ASSIGNED', 'BREAKDOWN', 'SERVICE']).order('code'),
    supabase.from('eq_usage').select('*').eq('project_id', p).eq('work_date', d),
    supabase.from('eq_asset_compliance').select('asset_id, locked'),
    supabase.from('eq_usage').select('*, eq_assets(code, name)').gte('work_date', addDays(today(), -7)).order('work_date', { ascending: false }).order('created_at', { ascending: false }).limit(80),
  ]);
  const machines = (as.data ?? []).filter((a: any) => L.cls[a.class_code]?.grp !== 'TOOL');
  const have = Object.fromEntries((us.data ?? []).map((u: any) => [u.asset_id, u]));
  const locked = new Set((cp.data ?? []).filter((c: any) => c.locked).map((c: any) => c.asset_id));
  const single = sp.asset ? (await supabase.from('eq_assets').select('id, code, name, class_code, hour_meter').eq('id', sp.asset).maybeSingle()).data : null;

  return (
    <div className="min-w-0">
      <Head kicker="günlük kullanım" title="Günlük kullanım (ekipman puantajı)" sub="Arıza saati projeye yansımaz, departmanın kullanılabilirlik oranına yazılır. Bekleme saati (sahada hazır, iş yok) bekleme ücretiyle yansır. Telematik bağlıysa saatler otomatik gelir; burada düzeltilir.">
        <Link href={`?p=${p}&d=${addDays(d, -1)}`} className="btn-ghost">← Önceki gün</Link>
        <Link href={`?p=${p}&d=${addDays(d, 1)}`} className="btn-ghost">Sonraki gün →</Link>
      </Head>
      <Flash sp={sp} />
      <div className="space-y-5 p-4 sm:p-6">
        {single && (
          <form action={addUsage} className="card grid gap-2 p-4 md:grid-cols-4 xl:grid-cols-8">
            <input type="hidden" name="asset_id" value={single.id} />
            <p className="font-semibold md:col-span-4 xl:col-span-8">{single.code} · {single.name}</p>
            <Field l="Tarih"><DateField name="work_date" defaultValue={d} className="input" /></Field>
            <Field l="Çalışma sa"><input name="work_hours" className="input" /></Field><Field l="Bekleme sa"><input name="standby_hours" className="input" /></Field><Field l="Arıza sa"><input name="breakdown_hours" className="input" /></Field>
            <Field l="Sayaç"><input name="meter_end" className="input" placeholder={String(single.hour_meter ?? '')} /></Field><Field l="Yakıt lt"><input name="fuel_lt" className="input" /></Field>
            <Field l="Operatör"><select name="operator_id" className="input"><option value="">—</option>{L.operators.filter((o: any) => (o.classes ?? []).includes(single.class_code)).map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>
            <Field l="Maliyet kodu (boş: tahsisten)"><input name="cost_code" className="input" /></Field>
            <Field l="Not" className="md:col-span-3 xl:col-span-6"><input name="note" className="input" /></Field>
            <label className="flex items-end gap-2 pb-2 text-[12px]"><input type="checkbox" name="report_breakdown" /> Arıza varsa iş emri aç</label>
            <button className="btn-gold self-end">Kaydet</button>
          </form>
        )}

        <form className="flex flex-wrap items-end gap-2">
          <Field l="Proje"><select name="p" defaultValue={p} className="input">{L.projects.map((x: any) => <option key={x.id} value={x.id}>{pjName(x)}</option>)}</select></Field>
          <Field l="Tarih"><DateField name="d" defaultValue={d} className="input" /></Field>
          <button className="btn-ghost">Aç</button>
        </form>

        <form action={addUsageBulk} className="space-y-2">
          <input type="hidden" name="project_id" value={p} /><input type="hidden" name="work_date" value={d} />
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[1000px] text-[12px]">
              <thead className="bg-surface-2 text-start text-muted"><tr>{['Ekipman', 'Sayaç', 'Çalışma sa', 'Bekleme sa', 'Arıza sa', 'Yakıt lt', 'Gün sonu sayaç', 'Operatör', 'Durum'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{machines.map((a: any) => {
                const u = have[a.id];
                return (
                  <tr key={a.id} className={`border-t border-border/70 ${u ? 'bg-ok/5' : ''}`}>
                    <td className="px-3 py-1.5"><Link className="font-mono text-gold" href={`/app/equipment/assets/${a.code}?tab=usage`}>{a.code}</Link> {a.name} {locked.has(a.id) && <span className="pill border-danger/60 text-danger">Kilitli</span>}</td>
                    <td className="px-3 py-1.5">{num(a.hour_meter, 0)}</td>
                    {u ? <><td className="px-3 py-1.5">{num(u.work_hours)}</td><td className="px-3 py-1.5">{num(u.standby_hours)}</td><td className="px-3 py-1.5">{num(u.breakdown_hours)}</td><td className="px-3 py-1.5">{num(u.fuel_lt)}</td><td className="px-3 py-1.5">{num(u.meter_end, 0)}</td><td className="px-3 py-1.5">{u.operator_name ?? '—'}</td><td className="px-3 py-1.5 text-ok">girildi · {u.source}</td></>
                      : <>
                        <td className="px-2 py-1"><input type="hidden" name="asset" value={a.id} /><input name={`w_${a.id}`} className="input !py-1" inputMode="decimal" /></td>
                        <td className="px-2 py-1"><input name={`s_${a.id}`} className="input !py-1" inputMode="decimal" /></td>
                        <td className="px-2 py-1"><input name={`b_${a.id}`} className="input !py-1" inputMode="decimal" /></td>
                        <td className="px-2 py-1"><input name={`f_${a.id}`} className="input !py-1" inputMode="decimal" /></td>
                        <td className="px-2 py-1"><input name={`m_${a.id}`} className="input !py-1" inputMode="decimal" /></td>
                        <td className="px-2 py-1"><select name={`o_${a.id}`} className="input !py-1"><option value="">—</option>{L.operators.filter((o: any) => (o.classes ?? []).includes(a.class_code)).map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></td>
                        <td className="px-3 py-1.5 text-warn">eksik</td></>}
                  </tr>);
              })}</tbody>
            </table>
          </div>
          {machines.length ? <div className="flex items-center justify-between"><p className="text-[12px] text-muted">{machines.length - Object.keys(have).length} ekipmanın {d} kaydı eksik.</p><button className="btn-gold">Doldurulan satırları kaydet</button></div> : <Empty t="Bu projede sahada ekipman yok." />}
        </form>

        <section className="card p-4">
          <p className="font-semibold">Son 7 gün · tüm projeler</p>
          <div className="mt-2 overflow-x-auto"><table className="tbl min-w-[860px] text-[12px]"><thead><tr><th>Tarih</th><th>Ekipman</th><th>Proje</th><th>Çalışma</th><th>Bekleme</th><th>Arıza</th><th>Yakıt</th><th>Operatör</th><th>WPS · maliyet kodu</th><th>Kaynak</th></tr></thead>
            <tbody>{(recent.data ?? []).map((u: any) => <tr key={u.id}><td>{u.work_date}</td><td className="font-mono">{u.eq_assets?.code}</td><td>{L.pj[u.project_id]?.job_no ?? '—'}</td><td>{num(u.work_hours)}</td><td>{num(u.standby_hours)}</td><td className={Number(u.breakdown_hours) ? 'text-danger' : ''}>{num(u.breakdown_hours)}</td><td>{num(u.fuel_lt)}</td><td>{u.operator_name ?? '—'}</td><td>{u.wps_code ?? '—'} · {u.cost_code ?? '—'}</td><td className="text-muted">{u.source}</td></tr>)}</tbody></table></div>
        </section>
      </div>
    </div>
  );
}
