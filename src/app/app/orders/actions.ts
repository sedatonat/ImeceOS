'use server';
import { assertFresh, formStamp, STAMP } from '@/lib/stale';
import { dbMessage } from '@/lib/db-message';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { PO_LINE_EXTRA, PO_FOLLOW_UP, readFields } from '@/lib/line-fields';
import { unitFromCode } from '@/lib/units';
import { readNumber } from '@/lib/form-number';
import { fmtNum } from '@/lib/format';
import { moneyIn } from '@/lib/form';
import { requirePrice } from '@/lib/price';
import { tx } from '@/lib/tx';
import { incotermFields } from '@/lib/incoterms';
import { overageEnabled } from '@/lib/overage';
import { tellSender } from '@/lib/decided';
import { todayIst } from '@/lib/day';
import { firstPlan, isWhole } from '@/lib/pay-plan';

const str = (f: FormData, k: string) => (f.get(k)?.toString().trim() || null);
const num = (v: string | null) => readNumber(v);
/** Fields of the header that are on the form (company, place, opening date …). */
const headerExtra = (f: FormData, keys: string[]) => Object.fromEntries(keys.filter((k) => f.has(k)).map((k) => [k, str(f, k)]));

/** Line fields that travel from the requisition line to the order line. */
const fromMrLine = (l: any) => ({ category_code: l.category_code, third_party_code: l.third_party_code, brand: l.brand, model: l.model, classification_1: l.classification_1, classification_2: l.classification_2, stock_code_2: l.item_code && l.item_code !== l.stock_code ? l.item_code : null });

/** The ticked requisition lines as order lines. A quantity over what is left is refused, unless the company allows an overage (the order then needs its approval). */
async function linesFromMr(supabase: any, f: FormData, mr_id: string) {
  const { data: bal } = await supabase.from('mr_line_balance').select('*').eq('mr_id', mr_id);
  const { data: lines } = await supabase.from('mr_lines_r').select('*').eq('mr_id', mr_id).eq('deleted', false).order('item_no');
  const over = await overageEnabled(supabase), vat_pct = num(str(f, 'vat_pct')) ?? 20, rows: any[] = [];
  for (const l of lines ?? []) {
    if (f.get(`sel_${l.id}`) !== 'on') continue;
    const left = Number((bal ?? []).find((x: any) => x.mr_line_id === l.id)?.remaining ?? l.qty), qty = num(str(f, `qty_${l.id}`)) ?? left;
    if (!over && qty > left) fail(tx('“{item}”: you wrote {a}, but only {b} is left on the requisition.', { item: l.description, a: fmtNum(qty, 3), b: fmtNum(left, 3) }));
    if (qty <= 0) continue;
    rows.push({
      mr_line_id: l.id, item_no: rows.length + 1, description: l.description, qty, unit: l.unit,
      unit_price: num(str(f, `price_${l.id}`)) ?? Number(l.est_unit_price ?? 0),
      vat_pct, cost_code: l.cost_code, wps_code: l.wps_code, ros_date: l.ros_date,
      stock_code: l.stock_code, work_code: l.work_code, material_type: l.material_type, buyer: l.buyer, tag_no: l.tag_no, drawing_no: l.drawing_no,
      manufacturer: l.manufacturer, supplier_part_no: l.supplier_part_no, system_code: l.system_code, size_info: l.size_info, material_info: l.material_info,
      ...fromMrLine(l),
    });
  }
  return rows;
}

export async function createPo(f: FormData) {
  const { supabase, user } = await requireActive();
  const mr_id = str(f, 'mr_id');
  // checked before the order exists: a refusal afterwards would leave an empty order behind, and a second one after the next try
  if (['sole_source', 'client_nominated', 'own_initiative'].includes(str(f, 'bidding_type') ?? '') && !str(f, 'sole_reason')) fail(tx('A justification is required for single source / client nominated / site initiative procurement.'));
  if (mr_id) await requirePrice(supabase);
  const rows = mr_id ? await linesFromMr(supabase, f, mr_id) : [];
  const { data: po, error } = await supabase.from('po').insert({
    ...headerExtra(f, ['company_id', 'job_number_id', 'country', 'city', 'delivery_address']),
    ...(str(f, 'opening_date') ? { opening_date: str(f, 'opening_date') } : {}),
    project_id: str(f, 'project_id'),
    vendor_id: str(f, 'vendor_id'),
    title: str(f, 'title'),
    remarks: str(f, 'remarks'),
    currency: str(f, 'currency') ?? 'TRY',
    ...incotermFields(f),
    is_blanket: f.get('is_blanket') === 'on',
    po_type: str(f, 'po_type') ?? 'PO',
    division: str(f, 'division') ?? '200',
    commodity: str(f, 'commodity') ?? 'GEN',
    budget_item: str(f, 'budget_item'),
    originator: str(f, 'originator') ?? user.id,
    bidding_type: str(f, 'bidding_type'),
    sole_reason: str(f, 'sole_reason'),
    delivery_place: str(f, 'delivery_place'),
    delivery_date: str(f, 'delivery_date'),
    retention_pct: num(str(f, 'retention_pct')) ?? 0,
    advance_pct: num(str(f, 'advance_pct')) ?? 0,
  }).select('id, number').single();
  if (error) fail(error.message);

  if (rows.length) await supabase.from('po_lines').insert(rows.map((r) => ({ po_id: po.id, ...r })));
  await audit(supabase, user, 'create_po', po.number, { mr_id });
  redirect(`/app/orders/${po.id}`);
}

export async function addPoLine(f: FormData) {
  const { supabase } = await requireActive();
  const po_id = str(f, 'po_id')!;
  const { data: po } = await supabase.from('po').select('status, blanket_id').eq('id', po_id).single();
  if (po?.status !== 'draft') fail(tx('Items can only be added to a draft order.'));
  if (po.blanket_id) fail(tx('A release order only takes items from blanket order items (Award tab).'));
  const { data: last } = await supabase.from('po_lines_r').select('item_no').eq('po_id', po_id).order('item_no', { ascending: false }).limit(1).maybeSingle();
  const U = await unitFromCode(supabase, str(f, 'stock_code'), str(f, 'unit') ?? 'EA', num(str(f, 'qty')));
  await supabase.from('po_lines').insert({
    po_id, item_no: Math.floor(Number(last?.item_no ?? 0)) + 1, stock_code: str(f, 'stock_code'), work_code: str(f, 'work_code'),
    description: str(f, 'description'), qty: U.qty, unit: U.unit,
    unit_price: num(str(f, 'unit_price')) ?? 0, vat_pct: num(str(f, 'vat_pct')) ?? 20,
    cost_code: str(f, 'cost_code'), wps_code: str(f, 'wps_code'),
  });
  revalidatePath(`/app/orders/${po_id}`);
}

export async function removePoLine(f: FormData) {
  const { supabase } = await requireActive();
  const { data: rec } = await supabase.from('inventory_summary').select('received').eq('po_line_id', str(f, 'id')).maybeSingle();
  if (Number(rec?.received ?? 0) > 0) fail(tx('An item already received into the warehouse cannot be deleted.'));
  await supabase.from('po_lines').update({ deleted: true }).eq('id', str(f, 'id'));
  revalidatePath(`/app/orders/${str(f, 'po_id')}`);
}

export async function addPayment(f: FormData) {
  const { supabase } = await requireActive();
  const po_id = str(f, 'po_id')!;
  await supabase.from('po_payment_plan').insert({
    po_id, description: str(f, 'description'), pay_type: str(f, 'pay_type'),
    amount: moneyIn(f, 'amount'), due_date: str(f, 'due_date'),
  });
  revalidatePath(`/app/orders/${po_id}`);
}

export async function removePayment(f: FormData) {
  const { supabase } = await requireActive();
  await supabase.from('po_payment_plan').delete().eq('id', str(f, 'id'));
  revalidatePath(`/app/orders/${str(f, 'po_id')}`);
}

export async function setPoStatus(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const id = str(f, 'id')!;
  const status = str(f, 'status')!;
  const { data: po } = await supabase.from('po').select('created_by, status, rev').eq('id', id).single();
  if (status === 'waiting') {
    await requirePrice(supabase);
    const [{ data: lines }, { data: plan }] = await Promise.all([
      supabase.from('po_lines_r').select('qty, unit_price, vat_pct').eq('po_id', id).eq('deleted', false),
      supabase.from('po_payment_plan').select('amount').eq('po_id', id),
    ]);
    if (!lines?.length) fail(tx('At least one line is required to send for approval.'));
    const total = lines.reduce((s, l) => s + Number(l.qty) * Number(l.unit_price) * (1 + Number(l.vat_pct) / 100), 0);
    const planned = (plan ?? []).reduce((s, p) => s + Number(p.amount), 0);
    if (Math.abs(total - planned) > 0.01) fail(tx('The payment plan total ({a}) does not equal the order total ({b}).', { a: planned.toFixed(2), b: total.toFixed(2) }));
  }
  if (status === 'approved' && po?.created_by === user.id && profile.role !== 'admin') fail(tx('You cannot approve an order you created.'));
  // The order is not closed while a delivery is open (receipt awaiting approval, quantity not arrived) or an invoice is open; the rule is also in the database (0053).
  if (status === 'closed' && po?.status !== 'closed') {
    const { data: open } = await supabase.rpc('po_close_blockers', { p_po: id });
    if ((open as string[] | null)?.length) fail(tx('The order cannot be closed: {a}.', { a: (open as string[]).map(dbMessage).join('; ') }));
  }
  const patch: any = { status };
  if (status === 'draft' && po?.status === 'approved') { patch.rev = (po.rev ?? 0) + 1; patch.revision_reason = str(f, 'reason'); } // revision (0082: reason goes to the change log)
  const { error } = await supabase.from('po').update(patch).eq('id', id);
  if (error) fail(error.message);
  await audit(supabase, user, `po_${status}`, id);
  revalidatePath(`/app/orders/${id}`);
}


/** PO goes to approval: ≥1 item, payment plan = total incl. VAT (written here when it is empty); chain from the approval steps (by amount threshold). */
export async function issuePo(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const id = str(f, 'id')!;
  const { data: po } = await supabase.from('po').select('number, status, currency, originator, created_by, bidding_type, sole_reason, vendor_id, is_blanket, rfq_id, rev, advance_pct, delivery_date').eq('id', id).single();
  if (['waiting', 'approved'].includes(po?.status)) fail(tx('This record has already been sent for approval. Reload the page.'));
  await requirePrice(supabase);
  if (!po?.vendor_id) fail(tx('Cannot send for approval without a vendor.'));
  const { data: vd } = await supabase.from('vendors').select('name, status, approved_until, payment_terms').eq('id', po.vendor_id).single();
  { // W3-01: same rule as the database guard (0092); checked early for a clear message.
    const { vendorBlockReason, blockText } = await import('@/lib/vendors');
    const why = vd ? blockText(vendorBlockReason(vd, todayIst())) : null;
    if (why) fail(tx('Vendor cannot be used: {a}', { a: `${vd!.name} (${why})` }));
  }
  // Blanket agreement policy (site rule): no blanket without an RFQ; in a revision the price does not change, only duration and adding/removing items
  if (po.is_blanket && !po.rfq_id) fail(tx('A blanket agreement must be linked to an RFQ (price control). Get prices with an RFQ first, or create the blanket agreement from the RFQ.'));
  if (po.is_blanket && Number(po.rev) > 0) {
    const { data: hist } = await supabase.from('line_history').select('op, before, after').eq('doc_type', 'po').eq('doc_id', id).eq('op', 'edit').gte('rev', 1);
    const changed = (hist ?? []).some((h: any) => h.before && h.after && Number(h.before.unit_price) !== Number(h.after.unit_price) && !h.before.deleted);
    if (changed) fail(tx('Unit price cannot be changed in a blanket agreement revision. If the price changes, open a new RFQ and a new blanket agreement.'));
  }
  const [{ data: lines }, { data: plan }] = await Promise.all([
    supabase.from('po_lines_r').select('qty, unit_price, vat_pct').eq('po_id', id).eq('deleted', false),
    supabase.from('po_payment_plan').select('id, description, amount').eq('po_id', id),
  ]);
  if (!lines?.length) fail(tx('At least one item is required to send for approval.'));
  if (lines.some((l) => Number(l.unit_price) <= 0)) fail(tx('There is an item with zero unit price. A "shadow" order with zeroed prices cannot be opened; if the price varies use a blanket agreement and release orders.'));
  if (['sole_source', 'client_nominated', 'own_initiative'].includes(po.bidding_type ?? '') && !po.sole_reason) fail(tx('A justification is required for single source / client nominated / site initiative procurement; it is shown to the project manager in the approval summary.'));
  const total = lines.reduce((s2, l) => s2 + Number(l.qty) * Number(l.unit_price) * (1 + Number(l.vat_pct) / 100), 0);
  const planned = (plan ?? []).reduce((s2, p) => s2 + Number(p.amount), 0), off = Math.abs(total - planned) > 0.01;
  // No plan yet: the whole amount in one line. That one line follows the total when the order changes; any other plan is the buyer's own and has to add up.
  const own = plan?.length ? null : firstPlan({ ...po, total }, vd?.payment_terms, todayIst()), whole = off && plan?.length === 1 && isWhole(plan[0]) ? plan[0] : null;
  if (!own && !whole && off) fail(tx('The payment plan total ({a}) does not equal the order total ({b}).', { a: planned.toFixed(2), b: total.toFixed(2) }));
  if (own || whole) {
    const { error } = own ? await supabase.from('po_payment_plan').insert(own.map((l) => ({ po_id: id, ...l }))) : await supabase.from('po_payment_plan').update({ amount: Math.round(total * 100) / 100 }).eq('id', whole!.id);
    if (error) fail(error.message);
  }
  const { buildChain, toTry } = await import('@/lib/approval');
  const { approveAlone } = await import('@/lib/approve-alone');
  const chain = await buildChain(supabase, 'po', await toTry(supabase, total, po.currency));
  await supabase.from('po_approvals').delete().eq('po_id', id);
  const now = new Date().toISOString();
  const { error: chErr } = await supabase.from('po_approvals').insert(chain.map((role_name, step) => ({ po_id: id, step, role_name, approver: step === 0 ? user.id : null, decision: step === 0 ? 'approved' : 'waiting', decided_at: step === 0 ? now : null })));
  if (chErr) fail(chErr.message);
  const { error: stError } = await supabase.from('po').update({ status: chain.length > 1 ? 'waiting' : 'approved' }).eq('id', id);
  if (stError) { await supabase.from('po_approvals').delete().eq('po_id', id); fail(stError.message); } // e.g. quote rule (0093)
  await audit(supabase, user, 'issue_po', po.number, { chain });
  const done = await approveAlone(supabase, 'po', id, user.id, profile.role === 'admin', chain);
  revalidatePath(`/app/orders/${id}`);
  ok([chain.length > 1 && done ? tx('Order approved. Nobody else approves it here, so sending was enough.') : done ? tx('Order approved (no other step in the approval chain).') : tx('Order sent for approval.'),
    own ? tx('It had no payment plan: the whole amount stands in it now.') : ''].filter(Boolean).join(' '));
}

export async function decidePo(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const id = str(f, 'po_id')!;
  const decision = str(f, 'decision')!;
  if (decision !== 'approved' && !str(f, 'remarks')) fail(tx('A reason is required to reject or hold.'));
  const { data: steps } = await supabase.from('po_approvals').select('*').eq('po_id', id).order('step');
  const next = (steps ?? []).find((s2) => s2.decision === 'waiting' || s2.decision === 'suspended');
  if (!next) fail(tx('No pending approval step.'));
  const { alone, canAct, roleLabel } = await import('@/lib/approval');
  const { data: po } = await supabase.from('po').select('created_by, originator, number').eq('id', id).single();
  if ((po?.created_by === user.id || po?.originator === user.id) && next.step > 0 && profile.role !== 'admin' && !(await alone(supabase, next.role_name))) fail(tx('You cannot approve an order you created (separation of duties).'));
  const can = await canAct(supabase, user.id, profile.role === 'admin', next.role_name);
  if (!can.ok) fail(tx('This step belongs to the "{a}" role. You do not have the role or a delegation.', { a: roleLabel(next.role_name) }));
  const { data: hit, error: apErr } = await supabase.from('po_approvals').update({ decision, approver: user.id, decided_at: new Date().toISOString(), remarks: [str(f, 'remarks'), can.via === 'delegation' ? tx('(by delegation)') : null].filter(Boolean).join(' ') }).eq('id', next.id).select('id');
  if (apErr) fail(apErr.message);
  if (!hit?.length) fail(tx('The approval step changed in the meantime. Reload the page.'));
  const last = next.step === Math.max(...(steps ?? []).map((s2) => s2.step));
  // Before the last step the record is already "waiting"; writing it again could overwrite a later approver's result.
  if ((decision === 'approved' && last) || decision === 'declined') {
    const { error: stErr } = await supabase.from('po').update({ status: decision }).eq('id', id);
    if (stErr) fail(stErr.message);
  }
  await audit(supabase, user, `po_${decision}`, po?.number ?? id, { step: next.role_name, via: can.via });
  if (decision !== 'approved' || last) await tellSender(supabase, user.id, { link: `/app/orders/${id}`, number: po?.number ?? '', decision, remarks: str(f, 'remarks'), sender: po?.originator ?? po?.created_by });
  revalidatePath(`/app/orders/${id}`);
}

export async function revokePo(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'po_id')!;
  const { data: steps } = await supabase.from('po_approvals').select('*').eq('po_id', id).order('step');
  const done = (steps ?? []).filter((s2) => s2.decision !== 'waiting');
  const mine = done[done.length - 1];
  if (!mine || mine.approver !== user.id || mine.step === 0) fail(tx('You have no approval to withdraw, or the next approver has already acted.'));
  await supabase.from('po_approvals').update({ decision: 'waiting', approver: null, decided_at: null }).eq('id', mine.id);
  await supabase.from('po').update({ status: 'waiting' }).eq('id', id);
  revalidatePath(`/app/orders/${id}`);
}

export async function updatePoHeader(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data: po } = await supabase.from('po').select('status, number').eq('id', id).single();
  if (po?.status !== 'draft') fail(tx('An approved / in-approval order cannot be changed; open a revision.'));
  if (['sole_source', 'client_nominated', 'own_initiative'].includes(str(f, 'bidding_type') ?? '') && !str(f, 'sole_reason')) fail(tx('A justification is required for single source / client nominated / site initiative procurement.'));
  await assertFresh(f, () => formStamp(supabase, 'po', id, STAMP.po));
  const { error } = await supabase.from('po').update({ ...headerExtra(f, ['company_id', 'country', 'city', 'delivery_address', 'opening_date', 'originator']), title: str(f, 'title'), remarks: str(f, 'remarks'), vendor_id: str(f, 'vendor_id'), currency: str(f, 'currency'), ...incotermFields(f), budget_item: str(f, 'budget_item'), bidding_type: str(f, 'bidding_type'), sole_reason: str(f, 'sole_reason'), delivery_place: str(f, 'delivery_place'), delivery_date: str(f, 'delivery_date'), retention_pct: num(str(f, 'retention_pct')) ?? 0, advance_pct: num(str(f, 'advance_pct')) ?? 0, print_template: str(f, 'print_template') }).eq('id', id);
  if (error) fail(error.message);
  await audit(supabase, user, 'update_po', po.number);
  revalidatePath(`/app/orders/${id}`);
}

/** Award: creates PO items from the selected MR items (or blanket order items) with details per item. */
export async function addAwardLines(f: FormData) {
  const { supabase, user } = await requireActive();
  const po_id = str(f, 'po_id')!;
  const { data: po } = await supabase.from('po').select('status, blanket_id, number').eq('id', po_id).single();
  if (po?.status !== 'draft') fail(tx('Items can only be added to a draft order.'));
  await requirePrice(supabase);
  const ids = f.getAll('line').map(String);
  if (!ids.length) fail(tx('No item selected.'));
  const { data: last } = await supabase.from('po_lines_r').select('item_no').eq('po_id', po_id).order('item_no', { ascending: false }).limit(1).maybeSingle();
  let n = Math.floor(Number(last?.item_no ?? 0));
  const rows: any[] = [];
  const over = await overageEnabled(supabase);
  for (const lid of ids) {
    const qty = num(str(f, `qty_${lid}`));
    if (!qty || qty <= 0) fail(tx('Enter a quantity.'));
    if (po.blanket_id) {
      const { data: bl } = await supabase.from('po_lines_r').select('*').eq('id', lid).single();
      const { data: used } = await supabase.from('po_lines_r').select('qty').eq('blanket_line_id', lid).eq('deleted', false);
      const left = Number(bl.qty) - (used ?? []).reduce((a, u) => a + Number(u.qty), 0);
      if (qty > left + 1e-9) fail(tx('Blanket item {item_no}: the total of all releases cannot exceed the blanket quantity (remaining {left}).', { item_no: bl.item_no, left }));
      rows.push({ po_id, blanket_line_id: lid, mr_line_id: bl.mr_line_id, item_no: num(str(f, `no_${lid}`)) ?? ++n, description: bl.description, qty, unit: bl.unit, unit_price: bl.unit_price, vat_pct: bl.vat_pct, cost_code: bl.cost_code, wps_code: bl.wps_code, ros_date: str(f, `ros_${lid}`) ?? bl.ros_date, stock_code: bl.stock_code, material_type: bl.material_type });
    } else {
      const { data: ml } = await supabase.from('v_mr_lines').select('*').eq('id', lid).single();
      if (ml.mr_status !== 'approved') fail(tx('MR {mr_number} is not approved.', { mr_number: ml.mr_number }));
      if (!over && qty > Number(ml.qty) - Number(ml.ordered_qty) + 1e-9) fail(tx('{mr_number} #{item_no}: remaining quantity {a}.', { mr_number: ml.mr_number, item_no: ml.item_no, a: Number(ml.qty) - Number(ml.ordered_qty) }));
      const { data: full } = await supabase.from('mr_lines_r').select('*').eq('id', lid).single();
      rows.push({ po_id, mr_line_id: lid, item_no: num(str(f, `no_${lid}`)) ?? ++n, description: str(f, `desc_${lid}`) ?? full.description, qty, unit: full.unit, unit_price: num(str(f, `price_${lid}`)) ?? 0, vat_pct: num(str(f, `vat_${lid}`)) ?? 20, cost_code: str(f, `cc_${lid}`) ?? full.cost_code, wps_code: full.wps_code, ros_date: str(f, `ros_${lid}`) ?? full.ros_date, buyer: str(f, `buyer_${lid}`) ?? full.buyer, stock_code: full.stock_code, work_code: full.work_code, material_type: str(f, `mt_${lid}`) ?? full.material_type, tag_no: full.tag_no, drawing_no: full.drawing_no, manufacturer: full.manufacturer, supplier_part_no: full.supplier_part_no, system_code: full.system_code, size_info: full.size_info, material_info: full.material_info, notes: str(f, `note_${lid}`), ...fromMrLine(full) });
    }
  }
  const { error } = await supabase.from('po_lines').insert(rows);
  if (error) fail(error.message);
  await audit(supabase, user, 'po_award_lines', po.number, { count: rows.length });
  redirect(`/app/orders/${po_id}`);
}

/** Extra fields of one order line. While the order is approved only the follow-up fields can change (database rule). */
export async function updatePoLine(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, po_id = str(f, 'po_id')!;
  const patch = readFields(f, [...PO_LINE_EXTRA, ...PO_FOLLOW_UP]);
  const { data, error } = await supabase.from('po_lines').update(patch).eq('id', id).eq('po_id', po_id).select('id');
  if (error) fail(error.message);
  if (!data?.length) fail(tx('The record was not saved: you may not have permission.'));
  revalidatePath(`/app/orders/${po_id}`);
  ok(tx('Line saved.'));
}

/** Edit / split a PO package item: the weight factor is used in cost allocation. */
export async function savePackItem(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { error } = await supabase.from('po_pack_items').update({ weight_coef: num(str(f, 'weight_coef')) ?? 1, net_weight: num(str(f, 'net_weight')), gross_weight: num(str(f, 'gross_weight')), notes: str(f, 'notes'), description: str(f, 'description') }).eq('id', id);
  if (error) fail(error.message);
  revalidatePath(`/app/orders/${str(f, 'po_id')}`);
}
export async function splitPackItem(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const parts = (str(f, 'parts') ?? '').split(/[;+\s]+/).map((x) => readNumber(x) ?? 0).filter((x) => x > 0);
  const { data: it } = await supabase.from('po_pack_items').select('*').eq('id', id).single();
  const sum = parts.reduce((a, b) => a + b, 0);
  if (!parts.length || sum >= Number(it.qty)) fail(tx('The sum of the parts ({sum}) must be less than the item quantity ({qty}); the remainder stays in the first item.', { sum, qty: it.qty }));
  const { id: _, created_at, ...rest } = it;
  await supabase.from('po_pack_items').update({ qty: Number(it.qty) - sum, weight_coef: Number(it.weight_coef) * (Number(it.qty) - sum) / Number(it.qty) }).eq('id', id);
  await supabase.from('po_pack_items').insert(parts.map((q, i) => ({ ...rest, qty: q, item_no: Number(it.item_no) + (i + 1) / 100, weight_coef: Number(it.weight_coef) * q / Number(it.qty) })));
  revalidatePath(`/app/orders/${str(f, 'po_id')}`);
}
