import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { saveCostCode, saveBudgetItem, toggleBudgetCost } from '../actions';
import { tx } from '@/lib/tx';

export default async function Maliyet() {
  const { supabase } = await requireActive();
  const [{ data: cc }, { data: bi }, { data: map }, { data: projects }] = await Promise.all([
    supabase.from('cost_codes').select('*').order('code'), supabase.from('budget_items').select('*, projects(job_no)').order('code'),
    supabase.from('budget_cost_codes').select('*'), supabase.from('projects').select('id, job_no'),
  ]);
  return (
    <div>
      <PageHead title={tx('Cost codes and budget items')} kicker={tx('BLIO ↔ cost code ↔ WPS mapping')} />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <section className="card p-4 lg:col-span-2">
          <p className="kicker">{tx('Budget item (BLIO) → cost codes')}</p>
          {(bi ?? []).map((b: any) => {
            const on = (map ?? []).filter((m) => m.budget_code === b.code).map((m) => m.cost_code);
            return (
              <div key={b.code} className="mt-3 rounded-lg border border-border/60 p-3">
                <p className="text-sm"><span className="font-mono text-gold">{b.code}</span> · {b.name} {b.projects && <span className="text-muted">· {b.projects.job_no}</span>}</p>
                <div className="mt-2 flex flex-wrap gap-1">{(cc ?? []).map((c) => { const x = on.includes(c.code); return <form key={c.code} action={toggleBudgetCost}><input type="hidden" name="budget_code" value={b.code} /><input type="hidden" name="cost_code" value={c.code} /><input type="hidden" name="on" value={x ? '0' : '1'} /><button className={`pill font-mono ${x ? 'border-gold text-gold' : 'border-border text-muted'}`}>{c.code}</button></form>; })}</div>
              </div>
            );
          })}
          <p className="kicker mt-6">{tx('Cost codes')}</p>
          <table className="tbl mt-2"><thead><tr><th>{tx('Code')}</th><th>{tx('Name')}</th><th>WPS</th></tr></thead><tbody>{(cc ?? []).map((c) => <tr key={c.code}><td className="font-mono">{c.code}</td><td>{c.name}</td><td className="font-mono">{c.wps_code ?? '—'}</td></tr>)}</tbody></table>
        </section>
        <div className="space-y-4">
          <section className="card p-4"><p className="kicker">{tx('Cost code')}</p>
            <form action={saveCostCode} className="mt-3 grid gap-2"><input name="code" required placeholder="03-110" className="input" /><input name="name" required placeholder={tx('Name')} className="input" /><input name="wps_code" placeholder={tx('WPS code')} className="input" /><button className="btn-gold">{tx('Save')}</button></form></section>
          <section className="card p-4"><p className="kicker">{tx('Budget item')}</p>
            <form action={saveBudgetItem} className="mt-3 grid gap-2"><input name="code" required placeholder="BLIO-03" className="input" /><input name="name" required placeholder={tx('Name')} className="input" /><select name="project_id" className="input"><option value="">{tx('Project')}</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select><button className="btn-gold">{tx('Save')}</button></form></section>
        </div>
      </div>
    </div>
  );
}
