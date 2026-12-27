import { May } from '@/components/ui';
import { canWrite } from '@/lib/rights';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import Refresh from '@/components/grid/Refresh';
import { requireActive, displayName } from '@/lib/session';
import { fmtNum } from '@/lib/format';
import { addReserve, attachReserves } from './actions';
import { tx } from '@/lib/tx';

export default async function Reserves(props: { searchParams: Promise<{ all?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const may = await canWrite(supabase, ['procurement.po_reserves.change', 'procurement.po_reserves.create']);
  const all = searchParams.all === '1';
  let q = supabase.from('po_reserves').select('*, vendors(name), po(id, number)').order('reserve_no', { ascending: false }).limit(1000);
  if (!all) q = q.is('po_id', null);
  const [{ data: rows }, { data: people }, { data: pos }, { data: vendors }, { data: projects }] = await Promise.all([
    q, supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active'),
    supabase.from('po').select('id, number, title').neq('status', 'closed').order('created_at', { ascending: false }).limit(1000),
    supabase.from('vendors').select('id, name').eq('status', 'active').order('name'),
    supabase.from('projects').select('id, job_no').eq('is_active', true).order('job_no'),
  ]);
  const who = (id?: string | null) => { const p = (people ?? []).find((x) => x.id === id); return p ? displayName(p) : '—'; };
  return (
    <div>
      <PageHead title={tx('PO awaiting reserves')} kicker={tx('Quantities reserved before an order exists, to be attached to one')} />
      <div className="space-y-3 p-4 sm:p-6">
        <div className="flex items-center gap-2">
          <Link href={all ? '?' : '?all=1'} className={`btn-ghost !py-1 ${all ? 'border-gold/60 text-gold' : ''}`}>{all ? '☑ ' : '☐ '}{tx('Show all PO awaiting reserves')}</Link>
          <Refresh />
        </div>
        <May write={may('procurement.po_reserves.change')}><form action={attachReserves} className="card space-y-2 p-2">
          <div className="overflow-x-auto"><table className="tbl min-w-full">
            <thead><tr><th /><th>{tx('Reserve #')}</th><th>{tx('Item description')}</th><th>{tx('Buyer')}</th><th>{tx('Vendor')}</th><th className="text-end">{tx('Qty')}</th><th className="text-end">{tx('Received qty')}</th><th className="text-end">{tx('Withdrawn qty')}</th><th>{tx('Unit')}</th><th>{tx('Stock code')}</th><th>PO</th></tr></thead>
            <tbody>
              {(rows ?? []).map((r: any) => (
                <tr key={r.id}>
                  <td>{!r.po_id && <input type="checkbox" name="reserve" value={r.id} aria-label={tx('Select')} />}</td><td className="font-mono">{r.reserve_no}</td><td>{r.description}</td><td>{who(r.buyer)}</td><td>{r.vendors?.name ?? '—'}</td>
                  <td className="num">{fmtNum(r.qty, 3)}</td><td className="num">{fmtNum(r.received_qty, 3)}</td><td className="num">{fmtNum(r.withdrawn_qty, 3)}</td><td>{r.unit}</td><td className="font-mono">{r.stock_code ?? '—'}</td>
                  <td>{r.po ? <Link href={`/app/orders/${r.po.id}`} className="code text-gold">{r.po.number}</Link> : '—'}</td>
                </tr>))}
              {!rows?.length && <tr><td colSpan={11} className="py-10 text-center text-muted">{tx('No records yet')}</td></tr>}
            </tbody>
          </table></div>
          <div className="flex flex-wrap items-center gap-2 p-2">
            <select name="po_id" aria-label="PO" className="input !w-auto"><option value="">{tx('Select an order')}</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number} · {p.title}</option>)}</select>
            <button className="btn-gold">{tx('Attach selected reserves to an existing PO')}</button>
          </div>
        </form></May>
        <details className="card p-4"><summary className="cursor-pointer text-sm text-gold">{tx('+ New reserve')}</summary>
          <May write={may('procurement.po_reserves.create')} hide><form action={addReserve} data-reset className="mt-3 grid gap-2 sm:grid-cols-5">
            <input name="description" required placeholder={tx('Item description')} className="input sm:col-span-2" />
            <select name="project_id" aria-label={tx('Project')} className="input">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select>
            <select name="buyer" aria-label={tx('Buyer')} defaultValue={user.id} className="input">{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select>
            <select name="vendor_id" aria-label={tx('Vendor')} className="input"><option value="">{tx('Vendor')}</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
            <input name="qty" required inputMode="decimal" placeholder={tx('Qty')} className="input" /><input name="received_qty" inputMode="decimal" placeholder={tx('Received qty')} className="input" /><input name="withdrawn_qty" inputMode="decimal" placeholder={tx('Withdrawn qty')} className="input" />
            <input name="unit" defaultValue="EA" aria-label={tx('Unit')} className="input" /><input name="stock_code" placeholder={tx('Stock code')} className="input" />
            <button className="btn-gold sm:col-span-5 sm:w-40">{tx('Save')}</button>
          </form></May></details>
      </div>
    </div>
  );
}
