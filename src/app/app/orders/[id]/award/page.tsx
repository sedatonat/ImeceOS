import { Select } from '@/components/ui';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { requireActive, displayName } from '@/lib/session';
import { fmtNum, fmtMoney, fmtDate, amountInput } from '@/lib/format';
import { MAT_TYPE } from '@/lib/grids';
import { addAwardLines } from '../../actions';
import { tx } from '@/lib/tx';

/** MR search (lower grid) or MR item search → "Award selected" → a form per item. For a release, blanket items. */
export default async function Award(props: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase } = await requireActive();
  const { data: po } = await supabase.from('po').select('id, number, status, blanket_id, project_id, currency').eq('id', params.id).maybeSingle();
  if (!po) notFound();
  const sel = ([] as string[]).concat(searchParams.sec ?? []);
  const q = typeof searchParams.q === 'string' ? searchParams.q : '';
  const mode = searchParams.mod === 'kalem' ? 'kalem' : 'mr';

  if (sel.length) {
    const [{ data: people }] = await Promise.all([supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active')]);
    let items: any[] = [];
    if (po.blanket_id) {
      const { data } = await supabase.from('po_lines_r').select('*').in('id', sel).order('item_no');
      const { data: used } = await supabase.from('po_lines_r').select('blanket_line_id, qty').in('blanket_line_id', sel).eq('deleted', false);
      items = (data ?? []).map((l) => ({ ...l, left: Number(l.qty) - (used ?? []).filter((u) => u.blanket_line_id === l.id).reduce((a, u) => a + Number(u.qty), 0), src: tx('Blanket') }));
    } else {
      const { data } = await supabase.from('v_mr_lines').select('*').in('id', sel).order('mr_number').order('item_no');
      items = (data ?? []).map((l: any) => ({ ...l, left: Number(l.qty) - Number(l.ordered_qty), src: l.mr_number }));
    }
    return (
      <div>
        <PageHead back={{ href: `/app/orders/${po.id}`, label: po.number }} title={tx('Item award · {number}', { number: po.number })} kicker={tx('{length} items selected · fill in the details for each', { length: items.length })}><Link href={`/app/orders/${po.id}/award`} className="btn-ghost">{tx('← Back to selection')}</Link></PageHead>
        <form action={addAwardLines} className="space-y-3 p-4 sm:p-6">
          <input type="hidden" name="po_id" value={po.id} />
          {items.map((l, i) => (
            <section key={l.id} className="card grid gap-2 p-4 text-sm sm:grid-cols-8">
              <input type="hidden" name="line" value={l.id} />
              <div className="rounded-lg bg-surface-2 p-2 text-[12px] sm:col-span-8">{tx('Award {a} / {length} ·', { a: i + 1, length: items.length })}{' '}<b>{l.src}</b>{' '}{tx('· #{a} {description} · remaining {b} {unit}{c}', { a: fmtNum(l.item_no, 0), description: l.description, b: fmtNum(l.left, 3), unit: l.unit, c: !po.blanket_id && l.est_unit_price ? tx(' · estimated price {a}', { a: fmtMoney(l.est_unit_price) }) : '' })}</div>
              <label className="text-[11px] text-muted">{tx('Item no.')}<input name={`no_${l.id}`} placeholder={tx('auto')} className="input" /></label>
              <label className="text-[11px] text-muted sm:col-span-3">{tx('Item description')}<input name={`desc_${l.id}`} defaultValue={l.description} disabled={!!po.blanket_id} className="input" /></label>
              <label className="text-[11px] text-muted">{tx('Quantity *')}<input inputMode="decimal" name={`qty_${l.id}`} defaultValue={amountInput(l.left > 0 ? l.left : '', 6)} className="input" /></label>
              {!po.blanket_id && <label className="text-[11px] text-muted">{tx('Unit price ({currency})', { currency: po.currency })}<input inputMode="decimal" name={`price_${l.id}`} defaultValue={amountInput(l.est_unit_price, 6)} className="input" /></label>}
              {!po.blanket_id && <label className="text-[11px] text-muted">{tx('VAT %')}<input name={`vat_${l.id}`} defaultValue="20" className="input" /></label>}
              <label className="text-[11px] text-muted">ROS<DateField name={`ros_${l.id}`} defaultValue={l.ros_date ?? ''} className="input" /></label>
              {!po.blanket_id && <>
                <label className="text-[11px] text-muted sm:col-span-2">{tx('Buyer')}<select name={`buyer_${l.id}`} className="input"><option value="">—</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select></label>
                <label className="text-[11px] text-muted sm:col-span-2">{tx('Material type')}<Select name={`mt_${l.id}`} defaultValue={l.material_type} className="input">{MAT_TYPE.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></label>
                <label className="text-[11px] text-muted">{tx('Cost code')}<input name={`cc_${l.id}`} defaultValue={l.cost_code ?? ''} className="input" /></label>
                <label className="text-[11px] text-muted sm:col-span-3">{tx('Note')}<input name={`note_${l.id}`} className="input" /></label>
              </>}
            </section>
          ))}
          <button className="btn-gold">{tx('Add all items to the order')}</button>
        </form>
      </div>
    );
  }

  let rows: any[] = [];
  if (po.blanket_id) {
    const { data } = await supabase.from('po_lines_r').select('*').eq('po_id', po.blanket_id).eq('deleted', false).order('item_no');
    const { data: used } = await supabase.from('po_lines_r').select('blanket_line_id, qty').in('blanket_line_id', (data ?? []).map((x) => x.id)).eq('deleted', false);
    rows = (data ?? []).map((l) => ({ ...l, left: Number(l.qty) - (used ?? []).filter((u) => u.blanket_line_id === l.id).reduce((a, u) => a + Number(u.qty), 0) }));
  } else {
    let qq = supabase.from('v_mr_lines').select('*').eq('mr_status', 'approved').eq('deleted', false).eq('job_no', (await supabase.from('projects').select('job_no').eq('id', po.project_id).single()).data?.job_no ?? '').order('mr_number').order('item_no').limit(800);
    if (q) qq = mode === 'kalem' ? qq.ilike('description', `%${q}%`) : qq.ilike('mr_number', `%${q}%`);
    rows = ((await qq).data ?? []).map((l: any) => ({ ...l, left: Number(l.qty) - Number(l.ordered_qty) })).filter((l) => l.left > 0);
  }
  const groups = po.blanket_id ? [[tx('Blanket order items'), rows]] as [string, any[]][] : Object.entries(rows.reduce((a: Record<string, any[]>, r) => { (a[r.mr_number] ??= []).push(r); return a; }, {}));
  return (
    <div>
      <PageHead back={{ href: `/app/orders/${po.id}`, label: po.number }} title={`${po.blanket_id ? tx('Item from blanket') : tx('Item award from MR')} · ${po.number}`} kicker={po.blanket_id ? tx('The total of all releases cannot exceed the blanket item quantity') : tx('Only remaining quantities of approved MRs awaiting an order are listed')}>
        <Link href={`/app/orders/${po.id}`} className="btn-ghost">{tx('← Back to order')}</Link>
      </PageHead>
      <div className="p-4 sm:p-6">
        {!po.blanket_id && (
          <form className="mb-3 flex flex-wrap gap-2">
            <select name="mod" defaultValue={mode} className="input !w-48"><option value="mr">{tx('MR search')}</option><option value="kalem">{tx('MR item search')}</option></select>
            <input name="q" defaultValue={q} placeholder={mode === 'kalem' ? tx('Search in item description') : tx('Search in MR number')} className="input max-w-sm" /><button className="btn-ghost">{tx('Search')}</button>
          </form>
        )}
        <form method="get" className="space-y-3">
          {groups.map(([g, ls]) => (
            <details key={g} open className="card p-3">
              <summary className="cursor-pointer text-sm font-medium"><span className="font-mono text-gold">{g}</span>{' '}{tx('· {length} items', { length: ls.length })}</summary>
              <div className="overflow-x-auto"><table className="tbl mt-2"><thead><tr><th>{tx('Select')}</th><th>#</th><th>{tx('Item description')}</th><th className="text-end">{tx('Qty')}</th><th className="text-end">{tx('Remaining')}</th><th>{tx('Item type')}</th><th>{tx('Cost')}</th><th>ROS</th></tr></thead>
                <tbody>{ls.map((l: any) => <tr key={l.id}><td><input type="checkbox" name="sec" value={l.id} disabled={l.left <= 0} /></td><td className="font-mono">{fmtNum(l.item_no, 0)}</td><td>{l.description}</td><td className="text-end">{fmtNum(l.qty, 3)} {l.unit}</td><td className="text-end">{fmtNum(l.left, 3)}</td><td className="text-[11px]">{MAT_TYPE.find(([k]) => k === l.material_type)?.[1] ?? ''}</td><td className="font-mono text-[11px]">{l.cost_code ?? '—'}</td><td>{fmtDate(l.ros_date)}</td></tr>)}</tbody></table></div>
            </details>
          ))}
          {!rows.length && <p className="text-sm text-muted">{tx('No items to award.')}</p>}
          {rows.length > 0 && <button className="btn-gold">{tx('Award selected →')}</button>}
        </form>
      </div>
    </div>
  );
}
