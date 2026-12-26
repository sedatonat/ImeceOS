import Link from 'next/link';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { PageHead } from '@/components/Shell';
import { Empty, Select } from '@/components/ui';
import DateField from '@/components/DateField';
import Refresh from '@/components/grid/Refresh';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { reorganize } from '../ext-actions';
import { findWords } from '@/lib/find-words';

/** Inventory reorganization: move stock to another location of the same warehouse, or correct its lot / expiry date. */
export default async function Reorganize({ searchParams }: { searchParams: { all?: string; depo?: string; q?: string } }) {
  const { supabase } = await requireActive();
  const q = (searchParams.q ?? '').replace(/[%,()*\\]/g, '').trim();
  let query = supabase.from('v_stock_place').select('*').order('inv_no').limit(300);
  if (searchParams.depo) query = query.eq('warehouse_id', searchParams.depo);
  query = findWords(query, q, ['description', 'stock_code', 'lot_no'], (w) => (/^\d{1,9}$/.test(w) ? `inv_no.eq.${w}` : undefined));
  const [{ data: rows }, { data: whs }, { data: locs }] = await Promise.all([query,
    supabase.from('warehouses').select('id, code, name').eq('is_active', true).order('code'),
    supabase.from('locations').select('id, code, warehouse_id').order('code')]);
  return (
    <div>
      <PageHead title={tx('Inventory reorganization')} kicker={tx('Change location, lot or expiry date inside the same warehouse; it is recorded as a transfer')}><Refresh /></PageHead>
      <div className="space-y-3 p-4 sm:p-6">
        <form className="flex flex-wrap gap-2">
          <select name="depo" defaultValue={searchParams.depo ?? ''} className="input max-w-xs"><option value="">{tx('All warehouses')}</option>{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select>
          <input name="q" defaultValue={q} placeholder={tx('Reserve #, stock code, description, lot #')} className="input max-w-sm" />
          <button className="btn-ghost">{tx('Search')}</button>
        </form>
        <form action={reorganize} className="card overflow-x-auto p-2">
          <table className="tbl min-w-full"><thead><tr><th>{tx('Select')}</th><th>{tx('Documents')}</th><th>{tx('Reserve #')}</th><th>{tx('Stock code')}</th><th>{tx('Description')}</th><th>{tx('Lot #')}</th><th>{tx('Expiry date')}</th><th>{tx('Warehouse')}</th><th>{tx('Location')}</th><th className="text-end">{tx('In stock')}</th><th className="text-end">{tx('Current custody qty')}</th><th>{tx('Unit')}</th><th className="text-end">{tx('Attachment count')}</th><th>{tx('Updated by')}</th><th>{tx('Quantity to move')}</th><th>{tx('New location')}</th><th>{tx('New lot #')}</th><th>{tx('New expiry date')}</th></tr></thead>
            <tbody>{firstRows(rows, searchParams).map((r: any) => (
              <tr key={r.id}>
                <td><input type="checkbox" name="k" value={r.id} /></td>
                <td><Link href={`/app/warehouse/envanter/${r.inventory_item_id}?sekme=ekler`} className="text-gold">{tx('Open')}</Link></td>
                <td className="font-mono">{r.inv_no}</td><td>{r.stock_code ?? '—'}</td><td>{r.description}</td><td>{r.lot_no ?? '—'}</td><td>{fmtDate(r.expiry_date)}</td><td>{r.warehouse_code}</td><td>{r.location_code ?? '—'}</td>
                <td className="num">{fmtNum(r.qty, 3)}</td><td className="num">{fmtNum(r.debit_qty, 3)}</td><td>{r.unit}</td><td className="num">{r.attachment_count}</td><td>{r.updated_by_name ?? '—'}</td>
                <td><input name={'q_' + r.id} defaultValue={numberInput(r.qty)} className="input !w-24 !py-1" /></td>
                <td><Select name={'tl_' + r.id} defaultValue={r.location_id ?? ''} className="input !py-1"><option value="">—</option>{(locs ?? []).filter((l) => l.warehouse_id === r.warehouse_id).map((l) => <option key={l.id} value={l.id}>{l.code}</option>)}</Select></td>
                <td><input name={'lot_' + r.id} className="input !w-28 !py-1" /></td>
                <td><DateField name={'exp_' + r.id} className="input !py-1" /></td>
              </tr>))}</tbody></table><MoreRows of={rows?.length ?? 0} limit={300} />
          {!rows?.length && <Empty compact title={tx('No stock for this filter')} />}
          <div className="flex justify-end border-t border-border p-3"><button className="btn-gold">{tx('Apply to selected lines')}</button></div>
        </form>
      </div>
    </div>
  );
}
