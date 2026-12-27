import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fxTo } from '@/lib/finance';
import { fmtNum, pctText } from '@/lib/format';
import { saveWorkItem } from '../actions';
import { tx, sys } from '@/lib/tx';

/** Common work items (multi-level BOQ): when the same work is entered with the same code on every WPS, project-wide total quantity,
 *  budget, requisition and order quantities read on one line. The parent level is the sum of all codes under it. */
export default async function IsKalemleri(props: { searchParams: Promise<{ p?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['work_items']);
  const [{ data: wi }, { data: projects }] = await Promise.all([supabase.from('work_items').select('*').order('code'), supabase.from('projects').select('id, job_no, name').order('job_no')]);
  const pid = searchParams.p ?? '';
  let bq: any = supabase.from('budget_lines').select('work_code, qty, unit, original_amount, approved_changes, currency, wps_code').not('work_code', 'is', null);
  if (pid) bq = bq.eq('project_id', pid);
  const [{ rate }, { data: bl }, { data: ml }, { data: pl }, { data: mrs }, { data: pos }] = await Promise.all([
    fxTo(supabase, 'TRY'), bq, supabase.from('mr_lines_r').select('work_code, qty, unit, mr_id').eq('deleted', false).not('work_code', 'is', null),
    supabase.from('po_lines_r').select('work_code, qty, unit, unit_price, po_id').eq('deleted', false).not('work_code', 'is', null),
    supabase.from('mr').select('id, project_id'), supabase.from('po').select('id, project_id, currency'),
  ]);
  const poCur = new Map<string, string | null>((pos ?? []).map((o: any) => [o.id, o.currency])); // amounts in TRY: orders of one work item come in several currencies
  const inP = (rows: any[], key: string, parents: any[]) => (pid ? rows.filter((r) => parents.find((x) => x.id === r[key])?.project_id === pid) : rows);
  const M = inP(ml ?? [], 'mr_id', mrs ?? []), P = inP(pl ?? [], 'po_id', pos ?? []);
  const under = (c: string, w: string) => w === c || w.startsWith(c + '.');
  const roll = (c: string) => {
    const b = (bl ?? []).filter((r: any) => under(c, r.work_code)); const m = M.filter((r: any) => under(c, r.work_code)); const p = P.filter((r: any) => under(c, r.work_code));
    return { bq: b.reduce((a: number, r: any) => a + Number(r.qty ?? 0), 0), ba: b.reduce((a: number, r: any) => a + (Number(r.original_amount) + Number(r.approved_changes)) * rate(r.currency), 0), wps: new Set(b.map((r: any) => r.wps_code)).size,
      mq: m.reduce((a: number, r: any) => a + Number(r.qty ?? 0), 0), pq: p.reduce((a: number, r: any) => a + Number(r.qty ?? 0), 0), pa: p.reduce((a: number, r: any) => a + Number(r.qty ?? 0) * Number(r.unit_price ?? 0) * rate(poCur.get(r.po_id)), 0) };
  };
  const depth = (c: string) => c.split('.').length - 1;
  return (
    <div>
      <PageHead title={tx('Common work items (lower BOQ level)')} kicker={tx('Same work has the same code everywhere · parent level = sum of its children · budget quantity ↔ requisition ↔ order')}>
        <form className="flex flex-wrap gap-2"><select name="p" defaultValue={pid} className="input !w-72"><option value="">{tx('All projects')}</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select><button className="btn-ghost">{tx('Show')}</button></form>
      </PageHead>
      <div className="grid gap-6 p-4 sm:p-6 xl:grid-cols-4">
        <div className="min-w-0 xl:col-span-3">
          <div className="card overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Code')}</th><th>{tx('Work item')}</th><th>{tx('Unit')}</th><th className="text-end">{tx('WPS count')}</th><th className="text-end">{tx('Budget quantity')}</th><th className="text-end">{tx('Budget amount')} (TRY)</th><th className="text-end">{tx('Requisition quantity')}</th><th className="text-end">{tx('Order quantity')}</th><th className="text-end">{tx('Order amount')} (TRY)</th><th className="text-end">{tx('Order / budget')}</th></tr></thead>
            <tbody>{(wi ?? []).map((w: any) => { const r = roll(w.code); const pct = r.bq ? Math.round((r.pq / r.bq) * 100) : null; return (
              <tr key={w.code} className={depth(w.code) === 0 ? 'font-semibold' : ''}><td className="font-mono" style={{ paddingLeft: 8 + depth(w.code) * 16 }}>{w.code}</td><td>{sys(w.name)}</td><td>{w.unit ?? '—'}</td><td className="text-end">{r.wps || ''}</td>
                <td className="text-end">{r.bq ? fmtNum(r.bq, 1) : ''}</td><td className="text-end">{r.ba ? fmtNum(r.ba, 0) : ''}</td><td className="text-end">{r.mq ? fmtNum(r.mq, 1) : ''}</td><td className="text-end">{r.pq ? fmtNum(r.pq, 1) : ''}</td><td className="text-end">{r.pa ? fmtNum(r.pa, 0) : ''}</td>
                <td className={`text-end ${pct != null && pct > 100 ? 'text-danger' : ''}`}>{pct != null ? pctText(pct) : ''}</td></tr>); })}</tbody></table></div>
          <p className="mt-2 text-[12px] text-muted">{tx('When units are mixed, the parent level total becomes meaningless; so if a work item has a unit, budget lines must be entered in the same unit.')}</p>
        </div>
        <May write={may('work_items')}><form action={saveWorkItem} className="card h-fit space-y-2 p-4">
          <p className="font-semibold">{tx('Add / edit work item')}</p>
          <input name="code" required placeholder={tx('Code (18.01.02)')} className="input font-mono" />
          <input name="name" required placeholder={tx('Name (Epoxy coating)')} className="input" />
          <input name="unit" placeholder={tx('Unit (m2)')} className="input" />
          <input name="parent_code" placeholder={tx('Parent level (from code if empty)')} className="input font-mono" />
          <textarea name="description" rows={2} placeholder={tx('Scope note')} className="input" />
          <button className="btn-gold">{tx('Save')}</button>
          <p className="text-[11px] text-muted">{tx('If the parent level is missing it is added first. Requisition and order lines carry the same code; "how much epoxy was done" across the project is a single line.')}</p>
        </form></May>
      </div>
    </div>
  );
}
