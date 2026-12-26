import { May } from '@/components/ui';
import { canWrite } from '@/lib/rights';
import { PageHead } from '@/components/Shell';
import { requireActive, displayName } from '@/lib/session';
import { tx } from '@/lib/tx';
import { addAuthorised, removeAuthorised } from './actions';
import { only } from '@/lib/only';

export default async function WarehouseUsers() {
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['warehouse_users']);
  const [{ data: whs }, { data: links }, { data: people }] = await Promise.all([
    supabase.from('warehouses').select('id, code, name').order('code'),
    supabase.from('warehouse_users').select('user_id, warehouse_id'),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active'),
  ]);
  const who = new Map((people ?? []).map((p) => [p.id, displayName(p)]));
  const wh = new Map((whs ?? []).map((w) => [w.id, `${w.code} · ${w.name}`]));
  const rows = (links ?? []).map((l) => ({ ...l, warehouse: wh.get(l.warehouse_id) ?? '', person: who.get(l.user_id) ?? '' }))
    .sort((a, b) => a.warehouse.localeCompare(b.warehouse) || a.person.localeCompare(b.person));
  return (
    <div>
      <PageHead title={tx('Warehouse authorised users')} kicker={tx('Warehouse permission: if people are assigned to a warehouse, only they (and admins) can post')} />
      <div className="p-4 sm:p-6">
        <section className="card overflow-x-auto p-4">
          <May write={may('warehouse_users')} hide><form action={addAuthorised} className="flex flex-wrap gap-2">
            <select name="warehouse_id" required defaultValue={only(whs)} aria-label={tx('Warehouse name')} className="input !w-64"><option value="">{tx('Warehouse name')}</option>{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select>
            <select name="user_id" required aria-label={tx('User')} className="input !w-64"><option value="">{tx('User')}</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select>
            <button className="btn-gold">{tx('Add')}</button>
          </form></May>
          <table className="tbl mt-3">
            <thead><tr><th>{tx('Warehouse name')}</th><th>{tx('User')}</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.warehouse_id + r.user_id}>
                  <td>{r.warehouse}</td><td>{r.person}</td>
                  <td><May write={may('warehouse_users')}><form action={removeAuthorised}><input type="hidden" name="warehouse_id" value={r.warehouse_id} /><input type="hidden" name="user_id" value={r.user_id} /><button className="text-[12px] text-danger">{tx('Remove')}</button></form></May></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-muted">{tx('{n} records.', { n: rows.length })}</p>
        </section>
      </div>
    </div>
  );
}
