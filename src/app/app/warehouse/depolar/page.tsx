import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import { tx } from '@/lib/tx';
import { PageHead } from '@/components/Shell';
import { requireActive, displayName } from '@/lib/session';
import { createWarehouse, addLocation, toggleWarehouseUser } from '../actions';

export default async function Depolar() {
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['locations', 'warehouse_users', 'warehouses:create']);
  const [{ data: whs }, { data: locs }, { data: wu }, { data: people }, { data: projects }] = await Promise.all([
    supabase.from('warehouses').select('*, projects(job_no)').order('code'),
    supabase.from('locations').select('*').order('code'),
    supabase.from('warehouse_users').select('*'),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').order('first_name').order('last_name').order('id'),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
  ]);
  return (
    <div>
      <PageHead title={tx('Warehouses and locations')} kicker={tx('Warehouse permission: if people are assigned to a warehouse, only they (and admins) can post')} />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {(whs ?? []).map((w: any) => {
            const users = (wu ?? []).filter((x) => x.warehouse_id === w.id).map((x) => x.user_id);
            return (
              <section key={w.id} className="card p-4">
                <p className="font-medium"><span className="font-mono text-gold">{w.code}</span> · {w.name} <span className="text-[12px] text-muted">({({ closed: tx('Closed warehouse'), open: tx('Open yard'), container: tx('Container'), central: tx('Central warehouse') } as Record<string, string>)[w.kind] ?? w.kind}{w.projects ? ` · ${w.projects.job_no}` : ''})</span></p>
                <p className="mt-2 text-[12px] text-muted">{tx('Locations')}</p>
                <div className="mt-1 flex flex-wrap gap-1">{(locs ?? []).filter((l) => l.warehouse_id === w.id).map((l) => <span key={l.id} className="pill border-border font-mono">{l.code}</span>)}</div>
                <May write={may('locations')} hide><form action={addLocation} className="mt-2 flex gap-2"><input type="hidden" name="warehouse_id" value={w.id} /><input name="codes" placeholder={tx('A-02, A-03, RACK-1')} className="input" /><button className="btn-ghost">{tx('Add')}</button></form></May>
                <p className="mt-3 text-[12px] text-muted">{tx('Authorised people')} {users.length ? '' : tx('(none assigned: all active users)')}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {(people ?? []).map((p) => {
                    const on = users.includes(p.id);
                    return <May key={p.id} write={may('warehouse_users')}><form key={p.id} action={toggleWarehouseUser}><input type="hidden" name="warehouse_id" value={w.id} /><input type="hidden" name="user_id" value={p.id} /><input type="hidden" name="on" value={on ? '0' : '1'} /><button className={`pill ${on ? 'border-gold text-gold' : 'border-border text-muted'}`}>{on ? '✓ ' : '+ '}{displayName(p)}</button></form></May>;
                  })}
                </div>
              </section>
            );
          })}
        </div>
        <section className="card h-fit p-4">
          <p className="kicker">{tx('New warehouse')}</p>
          <May write={may('warehouses:create')} hide><form action={createWarehouse} className="mt-3 grid gap-2">
            <input name="code" required placeholder={tx('Code (e.g. SITE-2)')} className="input" />
            <input name="name" required placeholder={tx('Name')} className="input" />
            <select name="kind" className="input"><option value="closed">{tx('Closed warehouse')}</option><option value="open">{tx('Open yard')}</option><option value="container">{tx('Container')}</option><option value="central">{tx('Central warehouse')}</option></select>
            <select name="project_id" className="input"><option value="">{tx('Project (optional)')}</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
            <button className="btn-gold">{tx('Create')}</button>
          </form></May>
        </section>
      </div>
    </div>
  );
}
