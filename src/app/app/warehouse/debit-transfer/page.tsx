import Link from 'next/link';
import { tx } from '@/lib/tx';
import { PageHead } from '@/components/Shell';
import { Empty, WizardSteps } from '@/components/ui';
import DateField from '@/components/DateField';
import { requireActive } from '@/lib/session';
import { fmtNum, amountInput } from '@/lib/format';
import { transferDebit } from '../ext-actions';
import { todayIst } from '@/lib/day';

/** Custody transfer: 1 from whom to whom → 2 which items. */
export default async function DebitTransfer(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const g = (k: string) => searchParams[k] ?? '';
  const next = g('adim') === '2' && g('from_user') && g('to_user');
  const [{ data: projects }, { data: held }] = await Promise.all([
    supabase.from('projects').select('id, job_no, name').order('job_no'),
    supabase.from('stock_docs').select('requested_by').eq('doc_type', 'debit').not('requested_by', 'is', null).limit(2000),
  ]);
  const holders = Array.from(new Set((held ?? []).map((h) => h.requested_by as string))).sort();
  let open: any[] = [];
  if (next) {
    const { data: out } = await supabase.from('stock_moves').select('id, qty, serial_no, inventory_items(inv_no, description, unit), warehouses(code), stock_docs!inner(number, doc_type, requested_by)')
      .eq('stock_docs.doc_type', 'debit').eq('stock_docs.requested_by', g('from_user')).lt('qty', 0).limit(500);
    const ids = (out ?? []).map((o) => o.id);
    const { data: back } = ids.length ? await supabase.from('stock_moves').select('ref_move_id, qty').in('ref_move_id', ids) : { data: [] as any[] };
    open = (out ?? []).map((o: any) => ({ ...o, left: -Number(o.qty) - (back ?? []).filter((b) => b.ref_move_id === o.id).reduce((a, b) => a + Number(b.qty), 0) })).filter((o) => o.left > 1e-9);
  }
  const Keep = () => <>{['project_id', 'from_user', 'issued_by', 'date', 'to_user', 'notes', 'date_reason'].map((k) => <input key={k} type="hidden" name={k} value={g(k)} />)}</>;
  return (
    <div>
      <PageHead title={tx('Debit transfer')} kicker={tx('Custody passes from one person to another: a return and a new custody, saved together')} />
      <div className="space-y-4 p-4 sm:p-6">
        <div className="max-w-xl"><WizardSteps steps={[tx('Who and when'), tx('Select items')]} cur={next ? 1 : 0} /></div>
        {!next ? (
          <form className="card grid max-w-3xl gap-3 p-5 sm:grid-cols-2"><input type="hidden" name="adim" value="2" />
            <div><label className="label">{tx('Project')}</label><select name="project_id" defaultValue={g('project_id')} className="input"><option value="">—</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></div>
            <div><label className="label">{tx('From user')}</label><input name="from_user" required list="dl-holders" defaultValue={g('from_user')} className="input" /></div>
            <div><label className="label">{tx('Issued by')}</label><input name="issued_by" required defaultValue={g('issued_by')} className="input" /></div>
            <div><label className="label">{tx('Transfer date')}</label><DateField name="date" required defaultValue={g('date') || todayIst()} className="input" /></div>
            <div><label className="label">{tx('To user')}</label><input name="to_user" required list="dl-holders" defaultValue={g('to_user')} className="input" /></div>
            <div><label className="label">{tx('Back-dating reason')}</label><input name="date_reason" defaultValue={g('date_reason')} placeholder={tx('only for past dates')} className="input" /></div>
            <div className="sm:col-span-2"><label className="label">{tx('Note')}</label><input name="notes" defaultValue={g('notes')} className="input" /></div>
            <datalist id="dl-holders">{holders.map((h) => <option key={h} value={h} />)}</datalist>
            <button className="btn-gold sm:w-32">{tx('Next')} →</button>
          </form>
        ) : (
          <form action={transferDebit} className="card overflow-x-auto p-2"><Keep />
            <p className="p-3 text-sm">{g('from_user')} → {g('to_user')}</p>
            <table className="tbl min-w-full"><thead><tr><th>{tx('Select')}</th><th>{tx('Issue / custody #')}</th><th>{tx('Reserve #')}</th><th>{tx('Item name')}</th><th>{tx('Serial #')}</th><th>{tx('Warehouse')}</th><th className="text-end">{tx('Open quantity')}</th><th className="text-end">{tx('Transfer quantity')}</th></tr></thead>
              <tbody>{open.map((o) => <tr key={o.id}><td><input type="checkbox" name="ref" value={o.id} /></td><td className="font-mono">{o.stock_docs?.number}</td><td className="font-mono">{o.inventory_items?.inv_no}</td><td>{o.inventory_items?.description}</td><td>{o.serial_no ?? '—'}</td><td>{o.warehouses?.code}</td><td className="num">{fmtNum(o.left, 3)} {o.inventory_items?.unit}</td><td className="text-end"><input inputMode="decimal" name={'q_' + o.id} defaultValue={amountInput(o.left, 6)} className="input !w-24 !py-1" /></td></tr>)}</tbody></table>
            {!open.length && <Empty compact title={tx('This person holds nothing in custody')} />}
            <div className="flex justify-between border-t border-border p-3"><Link href={`/app/warehouse/debit-transfer?${new URLSearchParams(Object.entries(searchParams).filter(([k, v]) => k !== 'adim' && v) as [string, string][])}`} className="btn-ghost">← {tx('Back')}</Link><button className="btn-gold">{tx('Transfer custody')}</button></div>
          </form>
        )}
      </div>
    </div>
  );
}
