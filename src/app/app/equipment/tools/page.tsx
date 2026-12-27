import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { TOOL_STATUS, addDays, pill, today } from '@/lib/equipment';
import { Field, Head, NotInstalled, Pill, lookups } from '../ui';
import { checkoutTool, returnTool } from '../actions';
import { fmtDay } from '@/lib/format';

export const dynamic = 'force-dynamic';

/** Custody of small tools and measuring instruments (Hilti ON!Track / ToolWatch): to whom, which project, when due back. A tool with expired calibration cannot be issued. */
export default async function Tools(props: { searchParams: Promise<{ all?: string; ok?: string; err?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['eq_tool_checkouts']);
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const t = today();
  const toolCls = L.classes.filter((c: any) => c.grp === 'TOOL').map((c: any) => c.code);
  const [as, co, cp] = await Promise.all([
    supabase.from('eq_assets').select('id, code, name, class_code, status, project_id').in('class_code', toolCls.length ? toolCls : ['-']).neq('status', 'DISPOSED').order('code'),
    supabase.from('eq_tool_checkouts').select('*').order('out_at', { ascending: false }).limit(300),
    supabase.from('eq_asset_compliance').select('asset_id, locked, expiring'),
  ]);
  const comp = Object.fromEntries((cp.data ?? []).map((c: any) => [c.asset_id, c]));
  const out = (co.data ?? []).filter((x: any) => x.status === 'OUT');
  const outIds = new Set(out.map((x: any) => x.asset_id));
  const A = Object.fromEntries((as.data ?? []).map((a: any) => [a.id, a]));
  return (
    <div className="min-w-0">
      <Head kicker={tx('small tools · custody')} title={tx('Tool custody')} sub={tx('Pick a tool by QR or code and issue it to a person / subcontractor / project. Overdue rows are red; a damaged return opens a maintenance work order, a lost tool leaves the fleet.')} />
      <div className="grid grid-cols-1 gap-6 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="min-w-0 space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="card p-4"><p className="kicker">{tx('Tool')}</p><p className="mt-1 text-2xl font-semibold">{(as.data ?? []).length}</p></div>
            <div className="card p-4"><p className="kicker">{tx('In custody')}</p><p className="mt-1 text-2xl font-semibold">{out.length}</p></div>
            <div className="card p-4"><p className="kicker">{tx('Return overdue')}</p><p className="mt-1 text-2xl font-semibold text-danger">{out.filter((x: any) => x.due_back && x.due_back < t).length}</p></div>
            <div className="card p-4"><p className="kicker">{tx('Calibration lock')}</p><p className="mt-1 text-2xl font-semibold text-warn">{(as.data ?? []).filter((a: any) => comp[a.id]?.locked).length}</p></div>
          </div>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[900px] text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{[tx('Tool'), tx('To'), tx('Project'), tx('Issued on'), tx('Due back'), tx('Status'), tx('Take back')].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{firstRows(co.data, sp).map((x: any) => (
                <tr key={x.id} className="border-t border-border/70"><td className="px-3 py-2"><Link className="font-mono text-gold" href={`/app/equipment/assets/${A[x.asset_id]?.code}`}>{A[x.asset_id]?.code}</Link> {A[x.asset_id]?.name}</td>
                  <td className="px-3 py-2">{x.to_name} <span className="text-muted">({x.to_kind === 'PERSON' ? tx('person') : x.to_kind === 'VENDOR' ? tx('subcontractor') : tx('project')})</span></td><td className="px-3 py-2">{L.pj[x.project_id]?.job_no ?? '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2">{fmtDay(x.out_at)}</td><td className={`px-3 py-2 ${x.status === 'OUT' && x.due_back && x.due_back < t ? 'font-semibold text-danger' : ''}`}>{fmtDay(x.due_back)}</td>
                  <td className="px-3 py-2"><Pill p={pill(TOOL_STATUS, x.status)} />{x.back_condition && <span className="ms-1 text-muted">{x.back_condition}</span>}</td>
                  <td className="px-3 py-2">{x.status === 'OUT' && <May write={may('eq_tool_checkouts')}><form action={returnTool.bind(null, x.id)} className="flex gap-1"><select name="status" className="input !py-1 text-[12px]"><option value="RETURNED">{tx('Intact')}</option><option value="DAMAGED">{tx('Damaged')}</option><option value="LOST">{tx('Lost item')}</option></select><input name="back_condition" placeholder={tx('condition')} className="input !w-28 !py-1 text-[12px]" /><button className="text-[12px] text-gold">{tx('Receive')}</button></form></May>}</td></tr>))}</tbody></table><MoreRows of={co.data?.length ?? 0} limit={300} />
          </div>
        </section>
        <May write={may('eq_tool_checkouts')} hide><form action={checkoutTool} className="card h-fit space-y-2 p-4">
          <p className="font-semibold">{tx('Issue')}</p>
          <Field l={tx('Tool')}><select name="asset_id" required className="input">{(as.data ?? []).filter((a: any) => !outIds.has(a.id)).map((a: any) => <option key={a.id} value={a.id} disabled={comp[a.id]?.locked}>{a.code} · {a.name}{comp[a.id]?.locked ? ` · ${tx('NO CALIBRATION / DOCUMENT')}` : comp[a.id]?.expiring ? ` · ${tx('calibration due soon')}` : ''}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-2"><Field l={tx('To')}><select name="to_kind" className="input"><option value="PERSON">{tx('Person')}</option><option value="VENDOR">{tx('Subcontractor')}</option><option value="PROJECT">{tx('Project / team')}</option></select></Field><Field l={tx('Due back')}><DateField name="due_back" defaultValue={addDays(t, 14)} className="input" /></Field></div>
          <Field l={tx('Name')}><input name="to_name" required className="input" placeholder={tx('Foreman Ramazan K.')} /></Field>
          <Field l={tx('Project')}><select name="project_id" className="input">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
          <Field l={tx('Condition at issue')}><input name="out_condition" defaultValue={tx('Good')} className="input" /></Field>
          <button className="btn-gold w-full">{tx('Issue')}</button>
        </form></May>
      </div>
    </div>
  );
}
