import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx, L } from '@/lib/tx';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum, amountInput } from '@/lib/format';
import { createCount, saveCount, decideCount } from '../actions';
import { countDue } from '@/lib/minstock';
import { AbcBadge } from '@/components/AbcBadge';
import ActionButton from '@/components/ActionButton';

const ST: Record<string, string> = L({ open: 'Open (status)', counted: 'Pending approval', closed: 'Closed' });

/** Weekly count: random sample; accuracy = share of items matching on quantity + location + label (PO+item); target 85%.
 *  Flow: open → counted (submitted for approval) → closed. Approval is by someone other than the opener / counter; on approval differences are written to stock with an approved adjustment document (ADJ). */
export default async function Sayim(props: { searchParams: Promise<{ all?: string; id?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['cycle_count_items']);
  const list = () => supabase.from('cycle_counts').select('*, warehouses(code), cycle_count_items(counted_qty, system_qty, location_ok, label_ok)').order('created_at', { ascending: false });
  // Counts that still need someone stay on top, however old they are; closed ones follow, newest first.
  const [{ data: whs }, { data: waiting }, { data: closed }] = await Promise.all([supabase.from('warehouses').select('id, code, name').order('code'), list().neq('status', 'closed').limit(200), list().eq('status', 'closed').limit(50)]);
  const counts: any[] = [...(waiting ?? []).sort((a: any, b: any) => Number(b.status === 'counted') - Number(a.status === 'counted')), ...(closed ?? [])];
  const acc = (it: any[]) => { const done = it.filter((x) => x.counted_qty !== null); return done.length ? done.filter((x) => Number(x.counted_qty) === Number(x.system_qty) && x.location_ok && x.label_ok).length / done.length : null; };
  // Count suggestion by ABC class (A monthly, B quarterly, C yearly; editable in company defaults). A suggestion list, not a forced plan.
  const [{ data: dueRows }, { data: cfg }] = await Promise.all([supabase.from('v_wh_count_due').select('*').limit(5000), supabase.from('wh_stock_settings').select('count_days_a, count_days_b, count_days_c').maybeSingle()]);
  const every = { A: cfg?.count_days_a, B: cfg?.count_days_b, C: cfg?.count_days_c };
  const RANK = { A: 0, B: 1, C: 2 } as Record<string, number>;
  const due = (dueRows ?? []).map((r: any) => ({ r, left: countDue(r.abc_class, r.days_since_count, every) })).filter((x) => x.left <= 0)
    .sort((a, b) => RANK[a.r.abc_class] - RANK[b.r.abc_class] || a.left - b.left).slice(0, 50);
  const whCode = (id: string) => (whs ?? []).find((w) => w.id === id)?.code;
  const cur = counts?.find((c) => c.id === searchParams.id);
  const { data: items } = cur ? await supabase.from('cycle_count_items').select('*, inventory_items(inv_no, description, unit), locations(code)').eq('count_id', cur.id) : { data: null };
  // shelf by shelf, the way it is counted
  items?.sort((a: any, b: any) => String(a.locations?.code ?? '~').localeCompare(String(b.locations?.code ?? '~')) || String(a.inventory_items?.inv_no).localeCompare(String(b.inventory_items?.inv_no)));
  return (
    <div>
      <PageHead title={tx('Stocktake')} back={{ href: '/app/warehouse', label: tx('Warehouse') }} kicker={tx('Weekly sample count · accuracy target 85%')} />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <section className="card p-4 lg:col-span-2">
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('No.')}</th><th>{tx('Warehouse')}</th><th>{tx('Date')}</th><th>{tx('Counted by')}</th><th className="text-end">{tx('Item')}</th><th className="text-end">{tx('Accuracy')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>{(counts ?? []).map((c: any) => { const a = acc(c.cycle_count_items ?? []); return <tr key={c.id}><td><Link href={`?id=${c.id}`} className="whitespace-nowrap font-mono text-gold">{c.number}</Link></td><td className="whitespace-nowrap">{c.warehouses?.code}</td><td>{fmtDate(c.count_date)}</td><td>{c.counted_by}</td><td className="text-end">{c.cycle_count_items?.length}</td><td className={`text-end ${a === null ? 'text-muted' : a * 100 >= c.target_pct ? 'text-ok' : 'text-danger'}`}>{a === null ? '—' : fmtNum(a * 100) + '%'}</td><td>{ST[c.status] ?? c.status}{c.adjust_doc_id && <Link href={`/app/warehouse/${c.adjust_doc_id}`} className="ms-1 font-mono text-[11px] text-gold">ADJ</Link>}</td></tr>; })}</tbody></table></div>
        </section>
        <May write={may('cycle_count_items')} hide><form action={createCount} className="card h-fit space-y-2 p-4"><p className="kicker">{tx('New count')}</p>
          <select name="warehouse_id" className="input">{(whs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select>
          <input name="counted_by" required placeholder={tx('Person / team counting')} className="input" />
          <div className="grid grid-cols-2 gap-2"><input name="sample" defaultValue="40" className="input" title={tx('Number of sample items')} /><input name="target_pct" defaultValue="85" className="input" title={tx('Target %')} /></div>
          <button className="btn-gold">{tx('Create sample')}</button></form></May>
        <section className="card overflow-x-auto p-4 lg:col-span-3">
          <p className="font-semibold">{tx('Suggested to count')} <span className="text-[12px] font-normal text-muted">· {tx('by ABC class: A monthly, B quarterly, C yearly · suggestion only')}</span></p>
          {due.length ? <table className="tbl mt-2"><thead><tr><th>ABC</th><th>{tx('Warehouse')}</th><th>{tx('Material')}</th><th className="text-end">{tx('Stock')}</th><th>{tx('Last counted')}</th><th className="text-end">{tx('Overdue (days)')}</th></tr></thead>
            <tbody>{due.map(({ r, left }) => <tr key={r.warehouse_id + r.item_key}><td><AbcBadge cls={r.abc_class} /></td><td>{whCode(r.warehouse_id)}</td><td>{r.description ?? r.item_key}</td><td className="text-end font-mono">{fmtNum(r.qty)} {r.unit}</td><td className="text-[12px]">{r.last_count ? fmtDate(r.last_count) : tx('never')}</td><td className="text-end font-mono">{r.last_count ? fmtNum(-left) : '—'}</td></tr>)}</tbody></table>
            : <p className="mt-2 text-[12px] text-muted">{tx('Nothing is due for counting.')}</p>}
        </section>
        {cur && (
          <May write={may('cycle_count_items')}><form action={saveCount} className="card overflow-x-auto p-4 lg:col-span-3"><input type="hidden" name="count_id" value={cur.id} />
            <p className="kicker">{cur.number} · {tx('count list')}</p>
            <table className="tbl mt-2"><thead><tr><th>{tx('Inv.')}</th><th>{tx('Item name')}</th><th>{tx('Location')}</th><th className="text-end">{tx('System')}</th><th className="text-end">{tx('Counted')}</th><th>{tx('Location correct')}</th><th>{tx('Label present')}</th><th>{tx('Note')}</th></tr></thead>
              <tbody>{firstRows(items, searchParams).map((i: any) => <tr key={i.id} className={i.counted_qty !== null && Number(i.counted_qty) !== Number(i.system_qty) ? 'text-danger' : ''}><td className="font-mono">{i.inventory_items?.inv_no}</td><td>{i.inventory_items?.description}</td><td>{i.locations?.code ?? '—'}</td><td className="text-end">{fmtNum(i.system_qty, 3)}</td>
                <td className="text-end"><input inputMode="decimal" name={'c_' + i.id} defaultValue={amountInput(i.counted_qty, 6)} disabled={cur.status !== 'open'} className="input !w-24 !py-0.5" /></td><td className="text-center"><input type="checkbox" name={'lo_' + i.id} defaultChecked={!!i.location_ok} /></td><td className="text-center"><input type="checkbox" name={'la_' + i.id} defaultChecked={!!i.label_ok} /></td><td><input name={'n_' + i.id} defaultValue={i.notes ?? ''} className="input !py-0.5" /></td></tr>)}</tbody></table><MoreRows of={items?.length ?? 0} />
            {cur.status === 'open' && <div className="mt-2 flex gap-2"><button className="btn-ghost">{tx('Save')}</button><button name="close" value="1" className="btn-gold">{tx('Save and submit for approval')}</button></div>}
            {cur.status === 'counted' && <div className="mt-2 flex items-center gap-2"><span className="flex-1 text-[12px] text-muted">{tx('On approval differences are written to stock as a count adjustment. Whoever opened / counted cannot approve.')}</span>
              <ActionButton formAction={decideCount} name="decision" value="returned" className="btn-ghost">{tx('Send back')}</ActionButton><ActionButton formAction={decideCount} name="decision" value="approved" className="btn-gold">{tx('Approve and close')}</ActionButton></div>}
          </form></May>
        )}
      </div>
    </div>
  );
}
