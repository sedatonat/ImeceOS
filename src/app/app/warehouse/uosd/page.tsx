import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { createUosd } from '../actions';

export default async function Uosd() {
  const { supabase } = await requireActive();
  const [{ data: list }, { data: rc }] = await Promise.all([
    supabase.from('uosd').select('*, stock_docs(number), uosd_items(count)').order('created_at', { ascending: false }),
    supabase.from('stock_docs').select('id, number').eq('doc_type', 'receipt').order('created_at', { ascending: false }).limit(200),
  ]);
  return (
    <div>
      <PageHead title="UOS&D" kicker="Uygunsuz · fazla · eksik · hasarlı malzeme raporu" />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <section className="card p-4 lg:col-span-2">
          <table className="tbl"><thead><tr><th>No</th><th>Giriş belgesi</th><th>Açan</th><th>Tarih</th><th className="text-end">Kalem</th><th>Durum</th></tr></thead>
            <tbody>{(list ?? []).map((u: any) => <tr key={u.id}><td><Link href={`/app/warehouse/uosd/${u.id}`} className="font-mono text-gold">{u.number}</Link></td><td>{u.stock_docs?.number ?? '—'}</td><td>{u.opened_by}</td><td>{fmtDate(u.opening_date)}</td><td className="text-end">{u.uosd_items?.[0]?.count ?? 0}</td><td>{u.status === 'open' ? 'Açık' : 'Kapalı'}</td></tr>)}</tbody></table>
          {!list?.length && <p className="mt-3 text-sm text-muted">Kayıt yok.</p>}
        </section>
        <section className="card h-fit p-4">
          <p className="kicker">Yeni UOS&D</p>
          <form action={createUosd} className="mt-3 grid gap-2">
            <select name="receipt_id" className="input"><option value="">Giriş belgesi</option>{(rc ?? []).map((r) => <option key={r.id} value={r.id}>{r.number}</option>)}</select>
            <input name="opened_by" required placeholder="Açan kişi" className="input" />
            <DateField name="opening_date" className="input" />
            <textarea name="notes" placeholder="Not" className="input" />
            <button className="btn-gold">Aç</button>
          </form>
        </section>
      </div>
    </div>
  );
}
