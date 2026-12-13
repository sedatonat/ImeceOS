import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { createCount, saveCount, decideCount } from '../actions';

const ST: Record<string, string> = { open: 'Açık', counted: 'Onay bekliyor', closed: 'Kapalı' };

/** Haftalık sayım: rastgele örnek; doğruluk = miktar + lokasyon + etiket (PO+kalem) eşleşen kalem oranı; hedef %85.
 *  Akış: açık → sayıldı (onaya gönderilir) → kapalı. Onayı sayımı açan / sayan dışında biri verir; onayda farklar onaylı düzeltme belgesiyle (ADJ) stoğa yazılır. */
export default async function Sayim({ searchParams }: { searchParams: { id?: string } }) {
  const { supabase } = await requireActive();
  const [{ data: whs }, { data: counts }] = await Promise.all([supabase.from('warehouses').select('id, code, name').order('code'), supabase.from('cycle_counts').select('*, warehouses(code), cycle_count_items(counted_qty, system_qty, location_ok, label_ok)').order('created_at', { ascending: false }).limit(50)]);
  const acc = (it: any[]) => { const done = it.filter((x) => x.counted_qty !== null); return done.length ? done.filter((x) => Number(x.counted_qty) === Number(x.system_qty) && x.location_ok && x.label_ok).length / done.length : null; };
  const cur = counts?.find((c) => c.id === searchParams.id);
  const { data: items } = cur ? await supabase.from('cycle_count_items').select('*, inventory_items(inv_no, description, unit), locations(code)').eq('count_id', cur.id) : { data: null };
  return (
    <div>
      <PageHead title="Stok sayımı" back={{ href: '/app/warehouse', label: 'Ambar' }} kicker="Haftalık örneklem sayımı · doğruluk hedefi %85" />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <section className="card p-4 lg:col-span-2">
          <table className="tbl"><thead><tr><th>No</th><th>Ambar</th><th>Tarih</th><th>Sayan</th><th className="text-end">Kalem</th><th className="text-end">Doğruluk</th><th>Durum</th></tr></thead>
            <tbody>{(counts ?? []).map((c: any) => { const a = acc(c.cycle_count_items ?? []); return <tr key={c.id}><td><Link href={`?id=${c.id}`} className="font-mono text-gold">{c.number}</Link></td><td>{c.warehouses?.code}</td><td>{fmtDate(c.count_date)}</td><td>{c.counted_by}</td><td className="text-end">{c.cycle_count_items?.length}</td><td className={`text-end ${a === null ? 'text-muted' : a * 100 >= c.target_pct ? 'text-ok' : 'text-danger'}`}>{a === null ? '—' : fmtNum(a * 100, 0) + '%'}</td><td>{ST[c.status] ?? c.status}{c.adjust_doc_id && <Link href={`/app/warehouse/${c.adjust_doc_id}`} className="ms-1 font-mono text-[11px] text-gold">ADJ</Link>}</td></tr>; })}</tbody></table>
        </section>
        <form action={createCount} className="card h-fit space-y-2 p-4"><p className="kicker">Yeni sayım</p>
          <select name="warehouse_id" className="input">{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select>
          <input name="counted_by" required placeholder="Sayan kişi / ekip" className="input" />
          <div className="grid grid-cols-2 gap-2"><input name="sample" defaultValue="40" className="input" title="Örnek kalem sayısı" /><input name="target_pct" defaultValue="85" className="input" title="Hedef %" /></div>
          <button className="btn-gold">Örneklemi oluştur</button></form>
        {cur && (
          <form action={saveCount} className="card overflow-x-auto p-4 lg:col-span-3"><input type="hidden" name="count_id" value={cur.id} />
            <p className="kicker">{cur.number} · sayım listesi</p>
            <table className="tbl mt-2"><thead><tr><th>Env.</th><th>Tanım</th><th>Lokasyon</th><th className="text-end">Sistem</th><th>Sayılan</th><th>Lokasyon doğru</th><th>Etiket var</th><th>Not</th></tr></thead>
              <tbody>{(items ?? []).map((i: any) => <tr key={i.id} className={i.counted_qty !== null && Number(i.counted_qty) !== Number(i.system_qty) ? 'text-danger' : ''}><td className="font-mono">{i.inventory_items?.inv_no}</td><td>{i.inventory_items?.description}</td><td>{i.locations?.code ?? '—'}</td><td className="text-end">{fmtNum(i.system_qty, 3)}</td>
                <td><input name={'c_' + i.id} defaultValue={i.counted_qty ?? ''} disabled={cur.status !== 'open'} className="input !w-24 !py-0.5" /></td><td className="text-center"><input type="checkbox" name={'lo_' + i.id} defaultChecked={!!i.location_ok} /></td><td className="text-center"><input type="checkbox" name={'la_' + i.id} defaultChecked={!!i.label_ok} /></td><td><input name={'n_' + i.id} defaultValue={i.notes ?? ''} className="input !py-0.5" /></td></tr>)}</tbody></table>
            {cur.status === 'open' && <div className="mt-2 flex gap-2"><button className="btn-ghost">Kaydet</button><button name="close" value="1" className="btn-gold">Kaydet ve onaya gönder</button></div>}
            {cur.status === 'counted' && <div className="mt-2 flex items-center gap-2"><span className="flex-1 text-[12px] text-muted">Onaylanınca farklar sayım düzeltmesi olarak stoğa yazılır. Sayımı açan / sayan onaylayamaz.</span>
              <button formAction={decideCount} name="decision" value="returned" className="btn-ghost">Geri gönder</button><button formAction={decideCount} name="decision" value="approved" className="btn-gold">Onayla ve kapat</button></div>}
          </form>
        )}
      </div>
    </div>
  );
}
