import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { StatusPill, StatusMark } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { UOSD } from '../../meta';
import { addUosdItem, setUosdStatus } from '../../actions';

export default async function UosdDetail({ params }: { params: { id: string } }) {
  const { supabase } = await requireActive();
  const { data: u } = await supabase.from('uosd').select('*, stock_docs(id, number)').eq('id', params.id).maybeSingle();
  if (!u) notFound();
  const [{ data: items }, { data: inv }] = await Promise.all([
    supabase.from('uosd_items').select('*, inventory_items(inv_no, description, unit)').eq('uosd_id', u.id),
    u.receipt_id
      ? supabase.from('stock_moves').select('inventory_item_id, qty, inventory_items(inv_no, description)').eq('doc_id', u.receipt_id)
      : supabase.from('inventory_items_r').select('inventory_item_id:id, inv_no, description').order('inv_no', { ascending: false }).limit(300),
  ]);
  return (
    <div>
      <PageHead title={u.number} back={{ href: '/app/warehouse/uosd', label: 'UOS&D' }} status={<StatusMark s={u.status} label={u.status === 'open' ? 'Açık' : 'Kapalı'} />}
        meta={<><span>{u.stock_docs?.number ?? 'Girişsiz'}</span><span>Açan {u.opened_by}</span><span>{fmtDate(u.opening_date)}</span></>}>
        <form action={setUosdStatus}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="status" value={u.status === 'open' ? 'closed' : 'open'} /><button className="btn-ghost">{u.status === 'open' ? 'Kapat' : 'Yeniden aç'}</button></form>
      </PageHead>
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <section className="card p-4 lg:col-span-2">
          <table className="tbl"><thead><tr><th>Env.</th><th>Tanım</th><th>Tür</th><th className="text-end">Miktar</th><th>Not</th></tr></thead>
            <tbody>{(items ?? []).map((i: any) => <tr key={i.id}><td className="font-mono">{i.inventory_items?.inv_no}</td><td>{i.inventory_items?.description}</td><td>{UOSD[i.uosd_type]}</td><td className="text-end">{fmtNum(i.qty, 3)} {i.inventory_items?.unit}</td><td className="text-[12px]">{i.notes}</td></tr>)}</tbody></table>
          {!items?.length && <p className="mt-3 text-sm text-muted">Kalem yok.</p>}
        </section>
        <section className="card h-fit p-4">
          <p className="kicker">Kalem ekle</p>
          <form action={addUosdItem} className="mt-3 grid gap-2">
            <input type="hidden" name="uosd_id" value={u.id} />
            <select name="inventory_item_id" required className="input">{(inv ?? []).map((x: any, k: number) => <option key={k} value={x.inventory_item_id}>{x.inventory_items?.inv_no ?? x.inv_no} · {x.inventory_items?.description ?? x.description}</option>)}</select>
            <select name="uosd_type" className="input">{Object.entries(UOSD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <input name="qty" required placeholder="Miktar" className="input" />
            <textarea name="notes" placeholder="Açıklama" className="input" />
            <button className="btn-gold">Ekle</button>
          </form>
        </section>
      </div>
    </div>
  );
}
