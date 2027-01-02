import Link from 'next/link';
import { tx } from '@/lib/tx';
import { PageHead } from '@/components/Shell';
import { Empty } from '@/components/ui';
import DateField from '@/components/DateField';
import { requireActive } from '@/lib/session';
import { fmtNum, amountInput } from '@/lib/format';
import GridScreen from '../GridScreen';
import { createProjectTransfer } from '../ext-actions';
import { todayIst } from '@/lib/day';

/** Transfers between projects: new, incoming (accept / reject on the record), outgoing. */
export default async function ProjectTransfers(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const yon = searchParams.yon === 'in' || searchParams.yon === 'new' ? searchParams.yon : 'out';
  const g = (k: string) => searchParams[k] ?? '';
  const { data: projects } = await supabase.from('projects').select('id, job_no, name').order('job_no');
  const options = (projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>);
  const tabs = <span className="seg">{([['new', tx('New transfer')], ['in', tx('Incoming')], ['out', tx('Outgoing')]] as const).map(([k, l]) => <Link key={k} href={`/app/warehouse/project-transfers?yon=${k}`} className={yon === k ? 'on' : ''}>{l}</Link>)}</span>;

  if (yon !== 'new') return <GridScreen grid={yon === 'in' ? 'pt_in' : 'pt_out'} sp={searchParams} title={yon === 'in' ? tx('Incoming transfers') : tx('Outgoing transfers')} actions={tabs}
    above={<form className="flex flex-wrap gap-2"><input type="hidden" name="yon" value={yon} /><select name="prj" defaultValue={g('prj')} className="input max-w-sm"><option value="">{tx('All projects')}</option>{options}</select><button className="btn-ghost">{tx('Apply')}</button></form>} />;

  const step2 = g('adim') === '2' && g('from_project') && g('to_project') && g('warehouse') && g('from_project') !== g('to_project');
  const [{ data: whs }, { data: rows }] = await Promise.all([
    supabase.from('warehouses').select('id, code, name').eq('is_active', true).order('code'),
    step2 ? supabase.from('v_stock_place').select('*').eq('project_id', g('from_project')).eq('warehouse_id', g('warehouse')).order('inv_no').limit(500) : Promise.resolve({ data: [] as any[] }),
  ]);
  const head = ['from_project', 'to_project', 'warehouse', 'date', 'requested_by', 'issued_by', 'date_reason'];
  return (
    <div>
      <PageHead title={tx('New transfer between projects')} kicker={tx('The material is issued at once and waits for the receiving project to accept it')}>{tabs}</PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <form className="card grid max-w-4xl gap-3 p-5 sm:grid-cols-2"><input type="hidden" name="yon" value="new" /><input type="hidden" name="adim" value="2" />
          <div><label className="label">{tx('From project')}</label><select name="from_project" defaultValue={g('from_project')} required className="input">{options}</select></div>
          <div><label className="label">{tx('To project')}</label><select name="to_project" defaultValue={g('to_project')} required className="input">{options}</select></div>
          <div><label className="label">{tx('Source warehouse')}</label><select name="warehouse" defaultValue={g('warehouse')} required className="input">{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></div>
          <div><label className="label">{tx('Withdrawal no.')}</label><p className="py-2 text-sm text-muted">{tx('Assigned on saving')}</p></div>
          <div><label className="label">{tx('Date')}</label><DateField name="date" required defaultValue={g('date') || todayIst()} className="input" /></div>
          <div><label className="label">{tx('Back-dating reason')}</label><input name="date_reason" defaultValue={g('date_reason')} placeholder={tx('only for past dates')} className="input" /></div>
          <div><label className="label">{tx('Requested by')}</label><input name="requested_by" required defaultValue={g('requested_by')} className="input" /></div>
          <div><label className="label">{tx('Issued by')}</label><input name="issued_by" required defaultValue={g('issued_by')} className="input" /></div>
          {g('from_project') && g('from_project') === g('to_project') && <p className="text-sm text-danger sm:col-span-2">{tx('Choose two different projects.')}</p>}
          <button className="btn-gold sm:w-40">{tx('List stock')} →</button>
        </form>
        {step2 && (
          <form action={createProjectTransfer} className="card overflow-x-auto p-2">{head.map((k) => <input key={k} type="hidden" name={k} value={g(k)} />)}
            <table className="tbl min-w-full"><thead><tr><th>{tx('Select')}</th><th>{tx('Reserve #')}</th><th>{tx('Item name')}</th><th>{tx('Location')}</th><th className="text-end">{tx('In stock')}</th><th className="text-end">{tx('Transfer quantity')}</th></tr></thead>
              <tbody>{(rows ?? []).map((r: any) => { const k = `${r.inventory_item_id}|${r.location_id ?? ''}`; return <tr key={k}><td><input type="checkbox" name="k" value={k} /></td><td className="font-mono">{r.inv_no}</td><td>{r.description}</td><td>{r.location_code ?? '—'}</td><td className="num">{fmtNum(r.qty, 3)} {r.unit}</td><td className="text-end"><input inputMode="decimal" name={'q_' + k} defaultValue={amountInput(r.qty, 6)} className="input !w-24 !py-1" /></td></tr>; })}</tbody></table>
            {!rows?.length && <Empty compact title={tx('The sending project has no stock in this warehouse')} />}
            <div className="flex justify-end border-t border-border p-3"><button className="btn-gold">{tx('Send transfer')}</button></div>
          </form>)}
      </div>
    </div>
  );
}
