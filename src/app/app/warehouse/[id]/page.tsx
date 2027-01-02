import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { StatusPill, StatusMark } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { DOC } from '../meta';
import { addMove, removeMove, issueReceipt, decideReceipt, setGateTimes } from '../actions';
import { withOk } from '@/lib/fail';
import FefoSelect from '@/components/FefoSelect';
import ExpiryField from '@/components/ExpiryField';

async function addMoveOk(f: FormData) { 'use server'; await withOk(() => addMove(f), tx('Line added.')); }
async function removeMoveOk(f: FormData) { 'use server'; await withOk(() => removeMove(f), tx('Line deleted.')); }
async function issueOk(f: FormData) { 'use server'; await withOk(() => issueReceipt(f), tx('Material receiving report sent for approval.')); }
async function decideOk(f: FormData) { 'use server'; await withOk(() => decideReceipt(f), f.get('decision') === 'approved' ? tx('Approved.') : tx('Rejected.')); }
async function gateOk(f: FormData) { 'use server'; await withOk(() => setGateTimes(f), tx('Gate times saved.')); }
import { roleLabel } from '@/lib/approval';
import { uploadAttachment, removeAttachment } from '@/app/app/document/actions';
import { fmtDateTime } from '@/lib/format';
import { numberInput } from '@/lib/number';
import DeleteButton from '@/components/DeleteButton';

export default async function StockDoc(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase } = await requireActive();
  const { data: d } = await supabase.from('stock_docs').select('*, w:warehouses!stock_docs_warehouse_id_fkey(code, name), tw:warehouses!stock_docs_to_warehouse_id_fkey(code, name), projects(job_no), vendors(name), shipments(scn), sc:po!stock_docs_for_po_fkey(id, number, vendors(name))').eq('id', params.id).maybeSingle();
  if (!d) notFound();
  const m = DOC[d.doc_type];
  const [{ data: moves }, { data: locs }, { data: items }, { data: stock }, { data: outs }] = await Promise.all([
    supabase.from('stock_moves').select('*, inventory_items(inv_no, description, unit), locations(code), warehouses(code), ref:ref_move_id(stock_docs(number))').eq('doc_id', d.id).order('created_at'),
    supabase.from('locations').select('id, code').eq('warehouse_id', d.warehouse_id).order('code'),
    d.doc_type === 'receipt'
      ? supabase.from('inventory_summary').select('id, inv_no, description, qty, received, unit').order('inv_no', { ascending: false }).limit(500)
      : Promise.resolve({ data: null }),
    d.doc_type !== 'receipt' && d.doc_type !== 'return'
      ? supabase.from('stock_balance').select('inventory_item_id, qty, inventory_items(inv_no, description, unit)').eq('warehouse_id', d.warehouse_id).gt('qty', 0)
      : Promise.resolve({ data: null }),
    d.doc_type === 'return'
      ? supabase.from('stock_moves').select('id, qty, inventory_item_id, inventory_items(inv_no, description), stock_docs!inner(number, doc_type)').in('stock_docs.doc_type', ['withdrawal', 'debit']).eq('warehouse_id', d.warehouse_id).lt('qty', 0).order('created_at', { ascending: false }).limit(300)
      : Promise.resolve({ data: null }),
  ]);
  // W3-11: FEFO order for issues (earliest use-by date still in stock first) and project end for the receipt shelf-life warning.
  const [{ data: lots }, projectEnd] = await Promise.all([
    stock ? supabase.from('v_wh_expiring').select('inventory_item_id, item_key, expiry_date').eq('warehouse_id', d.warehouse_id).gte('days_left', 0) : Promise.resolve({ data: null }),
    d.doc_type === 'receipt' && d.project_id ? projectEndDate(supabase, d.project_id) : Promise.resolve(null),
  ]);
  const firstExp = new Map<string, { key: string; exp: string }>();
  for (const l of (lots ?? []) as any[]) { const c = firstExp.get(l.inventory_item_id); if (!c || l.expiry_date < c.exp) firstExp.set(l.inventory_item_id, { key: l.item_key, exp: l.expiry_date }); }
  const stockOpts = stock ? Array.from((stock as any[]).reduce((m, s) => { const o = m.get(s.inventory_item_id); m.set(s.inventory_item_id, { ...s, qty: Number(o?.qty ?? 0) + Number(s.qty) }); return m; }, new Map<string, any>()).values()).map((s: any) => {
    const fe = firstExp.get(s.inventory_item_id);
    return { value: s.inventory_item_id, key: fe?.key ?? String(s.inventory_items?.description ?? '').trim().toLowerCase(), expiry_date: fe?.exp ?? null,
      label: `${s.inventory_items?.inv_no} · ${s.inventory_items?.description} (${tx('stock')} ${fmtNum(s.qty, 3)})${fe ? ` · ${tx('Exp.')} ${fmtDate(fe.exp)}` : ''}` };
  }) : null;
  const { data: appr } = await supabase.from('stock_doc_approvals').select('*').eq('doc_id', d.id).order('step');
  const { data: files } = await supabase.from('attachments').select('*').eq('doc_type', 'stock_doc').eq('doc_id', d.id).order('created_at', { ascending: false });
  const SD_CATS: [string, string][] = [['delivery_photo', tx('Delivery photo (mandatory for permanent material)')], ['delivery_note', tx('Delivery note / invoice copy')], ['signed', tx('Signed document scan')], ['general', tx('Other')]];
  const nextA = (appr ?? []).find((a) => a.decision === 'waiting');
  const locked = (d.doc_type === 'receipt' && d.status !== 'draft') || d.doc_type === 'project_in';
  const arrive = new Map((moves ?? []).filter((x: any) => d.doc_type === 'transfer' && Number(x.qty) > 0).map((x: any) => [x.ref_move_id, x]));
  const shown = (moves ?? []).filter((x: any) => d.doc_type !== 'transfer' || Number(x.qty) < 0);
  const F = (l: string, v: any) => (v ? <div><p className="text-muted">{l}</p><p>{v}</p></div> : null);
  return (
    <div>
      <PageHead title={`${m.label} · ${d.number}`} back={{ href: '/app/warehouse/belgeler', label: tx('Warehouse documents') }}
        status={<StatusMark s={d.status} label={({ draft: tx('Draft'), waiting: tx('In MRR approval'), approved: tx('Approved'), declined: tx('Rejected') } as any)[d.status] ?? d.status} />}
        meta={<><span className="code text-ink">{d.number}</span><span>{d.w?.code}{d.tw ? <> <span className="text-muted">→</span> {d.tw.code}</> : ''}</span><span>{fmtDate(d.doc_date)}</span></>}>
        <a href={`/api/print/warehouse/${d.id}`} target="_blank" className="btn-ghost">{tx('Print')}</a>
        <a href={`/api/label/warehouse/${d.id}`} target="_blank" className="btn-ghost">{tx('QR labels')}</a>
        {d.doc_type === 'transfer' && <a href={`/api/label/palet/${d.id}`} target="_blank" className="btn-gold">{tx('Pallet labels ({n})', { n: d.pallets ?? 1 })}</a>}
        {d.doc_type === 'receipt' && d.status === 'draft' && <Link href={`/app/warehouse/${d.id}/receive`} className="btn-gold">{d.shipment_id ? tx('Take from shipment / inventory') : tx('Take from inventory')}</Link>}
        {d.doc_type === 'receipt' && d.status === 'draft' && <form action={issueOk}><input type="hidden" name="id" value={d.id} /><button className="btn-ghost">{tx('Send to MRR approval')}</button></form>}
        <Link href={`/app/warehouse/belgeler?tur=${d.doc_type}`} className="btn-ghost">{tx('Back to list')}</Link>
      </PageHead>
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <section className="card grid grid-cols-2 gap-3 p-4 text-sm sm:grid-cols-4 lg:col-span-3">
          {F(tx('Project'), d.projects?.job_no)}{F(tx('Vendor'), d.vendors?.name)}{F(tx('Shipment'), d.shipments?.scn)}{F(tx('Invoice'), d.invoice_no)}{F(tx('Delivery note'), d.delivery_note_no)}{F(tx('Licence plate'), d.truck_no)}{F(tx('Work order'), d.work_order)}{F(tx('Equipment'), d.equipment_code)}{F(tx('For a subcontractor'), d.sc && <Link className="text-gold" href={`/app/orders/${d.sc.id}`}>{d.sc.vendors?.name} · {d.sc.number}</Link>)}
          {F(tx('Received by'), d.received_by)}{F(tx('Issued by'), d.issued_by)}{F(tx('Requester / custodian'), d.requested_by)}{F(tx('Returned by'), d.returned_by)}{F(tx('Transferred by'), d.transferred_by)}{F(tx('Back-dating reason'), d.date_reason)}{F(tx('Liquid operation'), d.is_liquid ? tx('Yes') : null)}{F(tx('Equipment work order'), d.eq_wo_number && <Link className="text-gold" href={`/app/equipment/maintenance/${d.eq_wo_number}`}>{d.eq_wo_number}</Link>)}{F(tx('Mass process'), d.mass_process ? tx('Yes') : null)}{F(tx('Update date'), d.updated_at && fmtDateTime(d.updated_at))}{F(tx('Note'), d.notes)}
        </section>
        {(appr ?? []).length > 0 && (
          <section className="card p-4 text-sm lg:col-span-3">
            <p className="kicker">{tx('MRR approval flow · warehouse → responsible unit / procurement → QC · a rejection returns the document to the warehouse')}</p>
            <div className="mt-2 flex flex-wrap gap-3">{(appr ?? []).map((a) => <span key={a.id} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-full ${a.decision === 'approved' ? 'bg-ok' : a.id === nextA?.id ? 'bg-warn' : a.decision === 'waiting' ? 'bg-border' : 'bg-danger'}`} />{roleLabel(a.role_name)}</span>)}</div>
            {nextA && <form action={decideOk} className="mt-2 flex flex-wrap gap-2"><input type="hidden" name="id" value={d.id} /><input name="remarks" placeholder={tx('Note (mandatory on rejection)')} className="input max-w-md" /><button name="decision" value="approved" className="btn-gold">{tx('Approve')}</button><button name="decision" value="declined" className="btn-danger">{tx('Reject')}</button></form>}
          </section>
        )}
        <section className="card overflow-x-auto p-4 lg:col-span-2">
          <p className="kicker">{tx('Document lines')}</p>
          <table className="tbl mt-2"><thead><tr><th>{tx('Inv.')}</th><th>{tx('Item name')}</th><th>{tx('Location')}</th><th>{tx('Serial / section')}</th><th className="text-end">{tx('Qty.')}</th><th /></tr></thead>
            <tbody>{shown.map((x: any) => (
              <tr key={x.id}><td className="font-mono">{x.inventory_items?.inv_no}</td><td>{x.inventory_items?.description}</td><td>{x.locations?.code ?? '—'}</td><td className="text-[12px]">{[x.serial_no, x.section, x.lot_no && `${tx('Lot #')} ${x.lot_no}`, x.expiry_date && `${tx('Exp.')} ${fmtDate(x.expiry_date)}`].filter(Boolean).join(' · ') || '—'}
                {(x.notes || x.external_ref || x.ref?.stock_docs) && <span className="block text-muted">{[x.ref?.stock_docs?.number, x.external_ref, x.notes].filter(Boolean).join(' · ')}</span>}
                {arrive.get(x.id) && (() => { const y: any = arrive.get(x.id); return <span className="block text-ok">→ {[y.warehouses?.code, y.locations?.code, y.lot_no && `${tx('Lot #')} ${y.lot_no}`, y.expiry_date && `${tx('Exp.')} ${fmtDate(y.expiry_date)}`].filter(Boolean).join(' · ')}</span>; })()}</td><td className="text-end">{fmtNum(Math.abs(Number(x.qty)), 3)} {x.inventory_items?.unit}</td>
                <td>{!locked && <form action={removeMoveOk}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="doc_id" value={d.id} /><DeleteButton what={x.inventory_items?.description} className="text-[12px] text-danger">{tx('Delete')}</DeleteButton></form>}</td></tr>))}</tbody></table>
          {!shown.length && <p className="mt-3 text-sm text-muted">{tx('No lines.')}</p>}
        </section>
        {!locked && <section className="card h-fit p-4">
          <p className="kicker">{tx('Add line')}</p>
          <form action={addMoveOk} className="mt-3 grid gap-2">
            <input type="hidden" name="doc_id" value={d.id} />
            {items && <select name="inventory_item_id" required className="input">{items.map((i: any) => <option key={i.id} value={i.id}>{i.inv_no} · {i.description} ({tx('received')} {fmtNum(i.received, 3)}/{fmtNum(i.qty, 3)} {i.unit})</option>)}</select>}
            {stockOpts && <FefoSelect name="inventory_item_id" options={stockOpts} />}
            {outs && (<>
              <select name="ref_move_id" required className="input">{outs.map((o: any) => <option key={o.id} value={o.id}>{o.stock_docs?.number} · {o.inventory_items?.description} ({fmtNum(-o.qty, 3)})</option>)}</select>
              <select name="inventory_item_id" required className="input">{Array.from(new Map(outs.map((o: any) => [o.inventory_item_id, o])).values()).map((o: any) => <option key={o.inventory_item_id} value={o.inventory_item_id}>{o.inventory_items?.inv_no} · {o.inventory_items?.description}</option>)}</select>
              <p className="text-[11px] text-muted">{tx('The returned item must match the selected issue.')}</p>
            </>)}
            <input name="qty" required placeholder={tx('Qty.')} className="input" />
            <select name="location_id" className="input"><option value="">{tx('Location')}</option>{(locs ?? []).map((l) => <option key={l.id} value={l.id}>{l.code}</option>)}</select>
            <div className="grid grid-cols-2 gap-2"><input name="serial_no" placeholder={tx('Serial no.')} className="input" /><input name="section" placeholder={tx('Section')} className="input" /></div>
            <input name="lot_no" placeholder={tx('Lot #')} className="input" />
            <input name="external_ref" placeholder={tx('External ref.')} className="input" />
            <input name="notes" placeholder={tx('Item note')} className="input" />
            {d.doc_type === 'receipt' ? <ExpiryField projectEnd={projectEnd} /> : <DateField name="expiry_date" className="input" title={tx('Use-by date')} />}
            <button className="btn-gold">+ {tx('Add')}</button>
          </form>
          {(stock && !stock.length) && <p className="mt-2 text-[12px] text-warn">{tx('No stock in this warehouse.')}</p>}
        </section>}
        {d.doc_type === 'receipt' && (() => { const w = d.gate_arrived_at ? Math.round(((d.gate_entered_at ? Date.parse(d.gate_entered_at) : Date.now()) - Date.parse(d.gate_arrived_at)) / 60000) : null; const free = d.free_minutes ?? 120; return (
          <section className="card p-4 lg:col-span-3">
            <p className="kicker">{tx('Waiting at gate')}{w != null ? ` · ${w} ${tx('min')}${d.gate_entered_at ? '' : ` (${tx('still waiting')})`}${w > free ? ` · ${tx('free time ({n} min) exceeded', { n: free })}` : ''}` : ''}</p>
            <form action={gateOk} className="mt-2 flex flex-wrap items-end gap-2 text-[12px]"><input type="hidden" name="id" value={d.id} />
              <label>{tx('Arrived at gate')}<input type="datetime-local" name="gate_arrived_at" defaultValue={d.gate_arrived_at ? new Date(Date.parse(d.gate_arrived_at) + 3 * 3600e3).toISOString().slice(0, 16) : ''} className="input mt-1" /></label>
              <label>{tx('Let in')}<input type="datetime-local" name="gate_entered_at" defaultValue={d.gate_entered_at ? new Date(Date.parse(d.gate_entered_at) + 3 * 3600e3).toISOString().slice(0, 16) : ''} className="input mt-1" /></label>
              <label>{tx('Free waiting (min)')}<input inputMode="numeric" name="free_minutes" defaultValue={numberInput(d.free_minutes ?? 120)} className="input mt-1 !w-24" /></label>
              <label>{tx('Licence plate')}<input name="truck_no" defaultValue={d.truck_no ?? ''} className="input mt-1 !w-32" /></label>
              <button className="btn-ghost">{tx('Save')}</button></form>
            <p className="mt-1 text-[11px] text-muted">{tx('If the carrier invoices demurrage, this record is the evidence; overruns are in the "Truck waiting" report.')}</p>
          </section>); })()}
        <section className="card p-4 lg:col-span-3">
          <p className="kicker">{tx('Attachments')} · {files?.length ?? 0}{d.doc_type === 'receipt' ? ` · ${tx('for permanent material the MRR cannot go to approval without a delivery photo; for consumables a delivery note copy is enough')}` : ''}</p>
          <div className="mt-2 grid gap-4 md:grid-cols-3">
            <ul className="divide-y divide-border/60 text-sm md:col-span-2">{(files ?? []).map((x: any) => (
              <li key={x.id} className="flex items-center gap-2 py-2"><span className="pill border-border text-[11px]">{SD_CATS.find((c) => c[0] === x.category)?.[1].split(' (')[0] ?? x.category}</span><a href={`/api/file/${x.id}`} className="flex-1 text-gold hover:underline">{x.file_name}</a><span className="text-[11px] text-muted">{fmtDateTime(x.created_at)}</span>
                <form action={removeAttachment}><input type="hidden" name="doc_type" value="stock_doc" /><input type="hidden" name="doc_id" value={d.id} /><input type="hidden" name="id" value={x.id} /><DeleteButton what={x.file_name} className="text-[12px] text-danger">{tx('Delete')}</DeleteButton></form></li>))}
              {!files?.length && <li className="py-2 text-muted">{tx('No attachments yet.')}</li>}</ul>
            <form action={uploadAttachment} className="grid gap-2"><input type="hidden" name="doc_type" value="stock_doc" /><input type="hidden" name="doc_id" value={d.id} />
              <select name="category" className="input">{SD_CATS.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select>
              <input type="file" name="file" accept="image/*,application/pdf" capture="environment" required className="text-sm" /><button className="btn-gold">{tx('Upload')}</button></form>
          </div>
        </section>
      </div>
    </div>
  );
}

/** Project end for the shelf-life warning: the prime contract end date, else the last finish in the project schedule. */
async function projectEndDate(supabase: any, projectId: string): Promise<string | null> {
  const { data: pc } = await supabase.from('fin_prime_contracts').select('end_date').eq('project_id', projectId).not('end_date', 'is', null).order('end_date', { ascending: false }).limit(1);
  if (pc?.[0]?.end_date) return pc[0].end_date;
  const { data: sch } = await supabase.from('pl_schedules').select('id').eq('project_id', projectId);
  if (!sch?.length) return null;
  const { data: act } = await supabase.from('pl_activities').select('finish_date').in('schedule_id', sch.map((x: any) => x.id)).not('finish_date', 'is', null).order('finish_date', { ascending: false }).limit(1);
  return act?.[0]?.finish_date ?? null;
}
