'use server';
import { fmtNum } from '@/lib/format';
import { assertFresh, formStamp, STAMP } from '@/lib/stale';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { unitFromCode } from '@/lib/units';
import { str, num } from '@/lib/form';
import { buildChain, canAct, roleLabel, toTry } from '@/lib/approval';
import { approveAlone } from '@/lib/approve-alone';
import { requirePrice } from '@/lib/price';
import { tx } from '@/lib/tx';
import { needsReason, supplyHits } from '@/lib/mr-supply';
import { tellSender } from '@/lib/decided';
import { MR_LINE_EXTRA, readFields } from '@/lib/line-fields';

const touch = () => ({ updated_at: new Date().toISOString() });

export async function createMr(f: FormData) {
  const { supabase, user } = await requireActive();
  // Required: title and project (the side card list matches this). WPS and ROS are recommended and can be completed before sending for approval.
  if (!str(f, 'title')) fail(tx('Enter a title.'));
  if (!str(f, 'project_id')) fail(tx('Select a project.'));
  if (str(f, 'urgency') && str(f, 'urgency') !== 'normal' && !str(f, 'urgency_reason')) fail(tx('A justification is required for an urgent / critical requisition.'));
  const firstDesc = str(f, 'line_description'), firstQty = num(f, 'line_qty');
  if (firstDesc && !(firstQty && firstQty > 0)) fail(tx('Enter a quantity for the first item (greater than zero).'));
  const commodity = (str(f, 'commodity') ?? 'GEN').toUpperCase();
  if (commodity !== 'GEN') {
    const { data: known } = await supabase.from('commodity_codes').select('code').eq('code', commodity).maybeSingle();
    if (!known) fail(tx('Unknown commodity code: {code}. Choose one from the list.', { code: commodity }));
  }
  const { data, error } = await supabase.from('mr').insert({
    company_id: str(f, 'company_id'), job_number_id: str(f, 'job_number_id'),
    project_id: str(f, 'project_id'), division: str(f, 'division') ?? '200', mr_type: str(f, 'mr_type') ?? 'MR',
    commodity, title: str(f, 'title'), remarks: str(f, 'remarks'),
    private_note: str(f, 'private_note'), wps_code: str(f, 'wps_code'), ros_date: str(f, 'ros_date'),
    budget_item: str(f, 'budget_item'), category_code: str(f, 'category_code'), originator: str(f, 'originator') ?? user.id,
    urgency: str(f, 'urgency') ?? 'normal', urgency_reason: str(f, 'urgency_reason'),
  }).select('id, number, rev').single();
  if (error) fail(error);
  // Optional first item: so a requisition can be opened on one screen with three fields (description, quantity, unit).
  let lineMsg = tx(' Add the items now.');
  if (firstDesc && firstQty) {
    const U = await unitFromCode(supabase, null, str(f, 'line_unit') ?? 'EA', firstQty);
    const { error: le } = await supabase.from('mr_lines').insert({ mr_id: data.id, rev: data.rev ?? 0, item_no: 1, description: firstDesc, material_type: 'permanent', qty: U.qty, unit: U.unit, entered_qty: U.entered_qty, entered_unit: U.entered_unit, currency: 'TRY', wps_code: str(f, 'wps_code'), ros_date: str(f, 'ros_date') });
    lineMsg = le ? tx(' The first item could not be added ({message}); add it again below.', { message: le.message }) : tx(' First item added.');
  }
  await audit(supabase, user, 'create_mr', data.number);
  ok(tx('Requisition {number} created.{lineMsg}', { number: data.number, lineMsg }), `/app/requisitions/${data.id}`);
}

/** The same need again: a new draft with the header and the items of an earlier requisition. Dates, urgency, reasons and approvals belong to the old one and stay there. */
export async function copyMr(f: FormData) {
  const { supabase, user } = await requireActive();
  const { data: old, error: oe } = await supabase.from('mr').select('id, number, rev, title, remarks, project_id, division, mr_type, commodity, wps_code, budget_item, category_code, company_id, job_number_id').eq('id', str(f, 'id')!).maybeSingle();
  if (oe) fail(oe);
  if (!old) fail(tx('Requisition not found.'));
  const { id: oldId, number: oldNumber, rev: oldRev, ...head } = old;
  const { data: items, error: ie } = await supabase.from('mr_lines_r')
    .select('item_no, description, material_type, item_code, stock_code, work_code, cost_code, wps_code, qty, unit, entered_qty, entered_unit, est_unit_price, currency, tag_no, drawing_no, notes, manufacturer, brand, model, system_code, size_info, supplier_part_no, third_party_code, material_info, standard_ref, sample_required, acceptance_test, spec_doc_id, category_code, classification_1, classification_2')
    .eq('mr_id', oldId).eq('rev', oldRev).eq('deleted', false).order('item_no');
  if (ie) fail(ie);
  const { data, error } = await supabase.from('mr').insert({ ...head, originator: user.id, urgency: 'normal' }).select('id, number, rev').single();
  if (error) fail(error);
  const { error: le } = items?.length ? await supabase.from('mr_lines').insert(items.map((l: any, i: number) => ({ ...l, item_no: i + 1, mr_id: data.id, rev: data.rev ?? 0 }))) : { error: null };
  await audit(supabase, user, 'create_mr', data.number, { copied_from: oldNumber });
  if (le) fail(tx('Requisition {number} was opened, but its items could not be copied: {message}', { number: data.number, message: le.message }));
  ok(tx('Requisition {number} was opened as a copy of {old}. Check the quantities and enter the date you need it.', { number: data.number, old: oldNumber }), `/app/requisitions/${data.id}`);
}

/** Header edit: title, description, private note, BLIO (locked once sent for approval), ROS, WPS. */
export async function updateMr(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data: mr } = await supabase.from('mr').select('status, issued_once, budget_item, number').eq('id', id).single();
  if (!mr || !['draft'].includes(mr.status)) fail(tx('Only a draft (or recalled for editing) requisition can be edited.'));
  const patch: any = { title: str(f, 'title'), remarks: str(f, 'remarks'), private_note: str(f, 'private_note'), ros_date: str(f, 'ros_date'), wps_code: str(f, 'wps_code'), urgency: str(f, 'urgency') ?? 'normal', urgency_reason: str(f, 'urgency_reason'), ...touch() };
  if (f.has('company_id')) patch.company_id = str(f, 'company_id');
  if (f.has('category_code')) patch.category_code = str(f, 'category_code');
  if (!mr.issued_once) patch.budget_item = str(f, 'budget_item');
  else if (str(f, 'budget_item') && str(f, 'budget_item') !== mr.budget_item) fail(tx('BLIO cannot be changed once the requisition has been sent for approval.'));
  await assertFresh(f, () => formStamp(supabase, 'mr', id, STAMP.mr));
  const { error } = await supabase.from('mr').update(patch).eq('id', id);
  if (error) fail(error);
  await audit(supabase, user, 'update_mr', mr.number);
  revalidatePath(`/app/requisitions/${id}`);
  ok(tx('Requisition details saved.'));
}

async function lineChecks(supabase: any, mr: any, f: FormData) {
  const r = await unitFromCode(supabase, str(f, 'stock_code'), str(f, 'unit') ?? 'EA', num(f, 'qty'));
  const cc = str(f, 'cost_code');
  if (cc && mr.budget_item) {
    const { data: ok } = await supabase.from('budget_cost_codes').select('cost_code').eq('budget_code', mr.budget_item).eq('cost_code', cc).maybeSingle();
    if (!ok) fail(tx('Cost code {cc} is not linked to the requisition\'s BLIO ({budget_item}). Link it on the Other → BLIO ~ cost code screen.', { cc, budget_item: mr.budget_item }));
  }
  return r;
}

export async function addLine(f: FormData) {
  const { supabase } = await requireActive();
  const mr_id = str(f, 'mr_id')!;
  const { data: mr } = await supabase.from('mr').select('status, rev, budget_item, blocked, project_id').eq('id', mr_id).single();
  if (!mr || mr.status !== 'draft') fail(tx('Lines can only be added to a draft requisition. Open a revision for an approved one.'));
  const U = await lineChecks(supabase, mr, f);
  const { data: last } = await supabase.from('mr_lines_r').select('item_no').eq('mr_id', mr_id).order('item_no', { ascending: false }).limit(1).maybeSingle();
  const item_no = num(f, 'item_no') ?? Math.floor(Number(last?.item_no ?? 0)) + 1;
  const { data: dup } = await supabase.from('mr_lines_r').select('id').eq('mr_id', mr_id).eq('item_no', item_no).eq('deleted', false).maybeSingle();
  if (dup) fail(tx('Line {item_no} already exists. To insert between, use a decimal (e.g. {item_no2}.10).', { item_no, item_no2: item_no }));
  const { error } = await supabase.from('mr_lines').insert({
    mr_id, rev: mr.rev, item_no, description: str(f, 'description'), material_type: str(f, 'material_type') ?? 'permanent',
    stock_code: str(f, 'stock_code'), item_code: str(f, 'stock_code'), cost_code: str(f, 'cost_code'), wps_code: str(f, 'wps_code'),
    qty: U.qty, unit: U.unit, entered_qty: U.entered_qty, entered_unit: U.entered_unit, work_code: str(f, 'work_code'), est_unit_price: num(f, 'est_unit_price'), currency: str(f, 'currency') ?? 'TRY', ros_date: str(f, 'ros_date'),
    tag_no: str(f, 'tag_no'), drawing_no: str(f, 'drawing_no'), notes: str(f, 'notes'), buyer: str(f, 'buyer'),
    manufacturer: str(f, 'manufacturer'), system_code: str(f, 'system_code'), size_info: str(f, 'size_info'),
    supplier_part_no: str(f, 'supplier_part_no'), material_info: str(f, 'material_info'),
    standard_ref: str(f, 'standard_ref'), sample_required: f.get('sample_required') === 'on', acceptance_test: str(f, 'acceptance_test'), // M117 (0097)
    ...readFields(f, MR_LINE_EXTRA),
  });
  if (error) fail(error);
  await supabase.from('mr').update(touch()).eq('id', mr_id);
  revalidatePath(`/app/requisitions/${mr_id}`);
  // Soft warning (W3-09): stock or open requests / orders already cover this code. The line is kept; a reason is asked before approval.
  const code = str(f, 'stock_code');
  const { data: sup } = code ? await supabase.rpc('mr_supply_numbers', { p_project: mr.project_id, p_code: code, p_mr: mr_id }) : { data: null };
  const hits = supplyHits((sup as any)?.[0]);
  ok(hits.length
    ? tx('Item {item_no} added. Note: {a}. Enter a reason on the line before sending for approval.', { item_no, a: hits.map((h) => `${supplyLabel(h.kind)} ${fmtNum(h.qty)}`).join(' · ') })
    : tx('Item {item_no} added.', { item_no }));
}

const supplyLabel = (k: string) => ({ own_stock: tx('Free in own warehouse'), central_stock: tx('Free in other warehouses'), open_mr: tx('Open requests'), open_po: tx('In transit / open order') } as Record<string, string>)[k] ?? k;

/** Extra fields of one line (classification, brand, codes); draft only. */
export async function updateMrLine(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, mr_id = str(f, 'mr_id')!;
  const { data: mr } = await supabase.from('mr').select('status').eq('id', mr_id).single();
  if (mr?.status !== 'draft') fail(tx('Only a draft (or recalled for editing) requisition can be edited.'));
  const patch: any = readFields(f, MR_LINE_EXTRA);
  if (f.has('item_code')) patch.item_code = str(f, 'item_code');
  const { error } = await supabase.from('mr_lines').update(patch).eq('id', id).eq('mr_id', mr_id);
  if (error) fail(error);
  revalidatePath(`/app/requisitions/${mr_id}`);
  ok(tx('Line saved.'));
}

/** Reason to keep buying although stock or an open request / order exists (W3-09). Draft only. */
export async function setStockReason(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, mr_id = str(f, 'mr_id')!;
  const { data: mr } = await supabase.from('mr').select('status').eq('id', mr_id).single();
  if (mr?.status !== 'draft') fail(tx('Only a draft (or recalled for editing) requisition can be edited.'));
  const { error } = await supabase.from('mr_lines').update({ stock_check_reason: str(f, 'stock_check_reason') }).eq('id', id).eq('mr_id', mr_id);
  if (error) fail(error);
  revalidatePath(`/app/requisitions/${mr_id}`);
  ok(tx('Reason saved.'));
}

export async function removeLine(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, mr_id = str(f, 'mr_id')!;
  const { data: mr } = await supabase.from('mr').select('status').eq('id', mr_id).single();
  if (mr?.status !== 'draft') fail(tx('Lines can only be deleted on a draft requisition.'));
  const { data: ordered } = await supabase.from('po_lines_r').select('id').eq('mr_line_id', id).eq('deleted', false).limit(1);
  if (ordered?.length) fail(tx('This line is linked to an order; it cannot be deleted.'));
  const { error } = await supabase.from('mr_lines').update({ deleted: true }).eq('id', id);
  if (error) fail(error);
  revalidatePath(`/app/requisitions/${mr_id}`);
  ok(tx('Item removed.'));
}

export async function issueForApproval(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const id = str(f, 'id')!;
  const { data: mr } = await supabase.from('mr').select('originator, number, status, blocked, budget_item').eq('id', id).single();
  if (mr?.originator !== user.id) fail(tx('Only the requester can send it for approval.'));
  if (['waiting', 'approved'].includes(mr.status)) fail(tx('This record has already been sent for approval. Reload the page.'));
  if (mr.blocked) fail(tx('The requisition is blocked; remove the block first.'));
  await requirePrice(supabase);
  const { data: lines } = await supabase.from('mr_lines_r').select('qty, est_unit_price, currency, cost_code').eq('mr_id', id).eq('deleted', false);
  if (!lines?.length) fail(tx('At least one line is required to send for approval.'));
  // W3-09: same check as the database guard, before the approval chain is built.
  const { data: cur } = await supabase.from('mr').select('rev').eq('id', id).single();
  const { data: sup } = await supabase.from('v_mr_line_supply').select('item_no, open_mr_qty, open_po_qty, free_qty_project, free_qty_central, stock_check_reason').eq('mr_id', id).eq('rev', cur?.rev ?? 0);
  const missing = (sup ?? []).filter((r: any) => needsReason(r));
  if (missing.length) fail(tx('Stock and duplicate check: lines {a} have free stock, open requests or open orders. Enter a reason on each line, then send again.', { a: missing.map((r: any) => Number(r.item_no)).join(', ') }));
  let total = 0;
  for (const l of lines) total += await toTry(supabase, Number(l.qty) * Number(l.est_unit_price ?? 0), l.currency);
  const chain = await buildChain(supabase, 'mr', total);
  await supabase.from('mr_approvals').delete().eq('mr_id', id);
  const now = new Date().toISOString();
  const { error } = await supabase.from('mr_approvals').insert(chain.map((role_name, step) => ({ mr_id: id, step, role_name, approver: step === 0 ? user.id : null, decision: step === 0 ? 'approved' : 'waiting', decided_at: step === 0 ? now : null })));
  if (error) fail(error);
  const { error: se } = await supabase.from('mr').update({ status: chain.length > 1 ? 'waiting' : 'approved', issued_once: true, ...touch() }).eq('id', id);
  if (se) { await supabase.from('mr_approvals').delete().eq('mr_id', id); fail(se); }
  await audit(supabase, user, 'issue_mr', mr.number, { total_try: Math.round(total), chain });
  const done = await approveAlone(supabase, 'mr', id, user.id, profile.role === 'admin', chain);
  revalidatePath(`/app/requisitions/${id}`);
  ok(chain.length > 1 && done ? tx('Requisition approved. Nobody else approves it here, so sending was enough.') : chain.length > 1 ? tx('Requisition sent for approval. Next: {a}.', { a: roleLabel(chain[1]) }) : tx('Requisition approved (no other step in the approval chain).'));
}

export async function decide(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const id = str(f, 'mr_id')!;
  const decision = str(f, 'decision') as 'approved' | 'declined' | 'suspended';
  if (decision !== 'approved' && !str(f, 'remarks')) fail(tx('A reason is required to reject or put on hold.'));
  const { data: steps } = await supabase.from('mr_approvals').select('*').eq('mr_id', id).order('step');
  const next = (steps ?? []).find((s) => s.decision === 'waiting' || s.decision === 'suspended');
  if (!next) fail(tx('No pending approval step.'));
  const can = await canAct(supabase, user.id, profile.role === 'admin', next.role_name);
  if (!can.ok) fail(tx('This step belongs to the "{a}" role. You do not have the role or a delegation.', { a: roleLabel(next.role_name) }));
  const remarks = [str(f, 'remarks'), can.via === 'delegation' ? tx('(by delegation)') : null].filter(Boolean).join(' ');
  const { data: hit, error: apErr } = await supabase.from('mr_approvals').update({ decision, approver: user.id, decided_at: new Date().toISOString(), remarks }).eq('id', next.id).select('id');
  if (apErr) fail(apErr);
  if (!hit?.length) fail(tx('The approval step changed in the meantime. Reload the page.'));
  const last = next.step === Math.max(...(steps ?? []).map((s) => s.step));
  const status = decision === 'approved' ? (last ? 'approved' : 'waiting') : decision === 'declined' ? 'declined' : 'waiting';
  // Before the last step the record is already "waiting"; writing it again could overwrite a later approver's result.
  const patch = (decision === 'approved' && last) || decision === 'declined' ? { status, ...touch() } : touch();
  const { data: mr, error: stErr } = await supabase.from('mr').update(patch).eq('id', id).select('number, originator').single();
  if (stErr) fail(stErr);
  await audit(supabase, user, `mr_${decision}`, mr?.number ?? id, { step: next.role_name, via: can.via });
  if (decision !== 'approved' || last) await tellSender(supabase, user.id, { link: `/app/requisitions/${id}`, number: mr?.number ?? '', decision, remarks: str(f, 'remarks'), sender: mr?.originator });
  revalidatePath(`/app/requisitions/${id}`);
  ok(decision === 'approved' ? (status === 'approved' ? tx('Approved. The requisition is now ready to order.') : tx('Your approval was saved; the requisition moved to the next approver.')) : decision === 'declined' ? tx('Requisition rejected; returned to the requester.') : tx('Requisition put on hold.'));
}

/** Add approver: adds a role step at the end of the chain (or before the pending step). */
export async function addApprover(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'mr_id')!, role = str(f, 'role_name')!;
  const { data: steps } = await supabase.from('mr_approvals').select('step').eq('mr_id', id).order('step', { ascending: false }).limit(1);
  await supabase.from('mr_approvals').insert({ mr_id: id, step: (steps?.[0]?.step ?? 0) + 1, role_name: role, approver: str(f, 'approver'), decision: 'waiting' });
  await supabase.from('mr').update({ status: 'waiting' }).eq('id', id).eq('status', 'approved');
  await audit(supabase, user, 'mr_add_approver', id, { role });
  revalidatePath(`/app/requisitions/${id}`);
  ok(tx('Added to the approval chain: {a}.', { a: roleLabel(role) }));
}

/** Withdraw approval: only if the next approver has not acted. */
export async function revoke(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'mr_id')!;
  const { data: steps } = await supabase.from('mr_approvals').select('*').eq('mr_id', id).order('step');
  const done = (steps ?? []).filter((s) => s.decision !== 'waiting');
  const mineLast = done[done.length - 1];
  if (!mineLast || mineLast.approver !== user.id || mineLast.step === 0) fail(tx('You have no approval to withdraw, or the next approver has already acted.'));
  const { data: po } = await supabase.from('po_lines_r').select('id, mr_lines!inner(mr_id)').eq('mr_lines.mr_id', id).limit(1);
  if (po?.length) fail(tx('An order was opened from this requisition; the approval cannot be withdrawn.'));
  await supabase.from('mr_approvals').update({ decision: 'waiting', approver: null, decided_at: null }).eq('id', mineLast.id);
  await supabase.from('mr').update({ status: 'waiting' }).eq('id', id);
  await audit(supabase, user, 'mr_revoke', id, { step: mineLast.role_name });
  revalidatePath(`/app/requisitions/${id}`);
  ok(tx('Your approval was withdrawn.'));
}

/** The requester recalls it for editing before all approvals are done; the chain is reset. */
export async function claimForEdit(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data: mr } = await supabase.from('mr').select('originator, status').eq('id', id).single();
  if (mr?.originator !== user.id) fail(tx('Only the requester can recall it.'));
  if (mr.status !== 'waiting' && mr.status !== 'declined') fail(tx('Only a requisition in approval can be recalled.'));
  await supabase.from('mr_approvals').delete().eq('mr_id', id);
  await supabase.from('mr').update({ status: 'draft', ...touch() }).eq('id', id);
  await audit(supabase, user, 'mr_claim', id);
  revalidatePath(`/app/requisitions/${id}`);
  ok(tx('Requisition recalled for editing; the approval chain was reset.'));
}

/** Revision of an approved requisition: same header, the new revision's line list starts empty. */
export async function revise(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data: mr } = await supabase.from('mr').select('rev, status').eq('id', id).single();
  if (mr?.status !== 'approved') fail(tx('Only an approved requisition can be revised.'));
  await supabase.from('mr_approvals').delete().eq('mr_id', id);
  await supabase.from('mr').update({ status: 'draft', rev: (mr?.rev ?? 0) + 1, ...touch() }).eq('id', id);
  await audit(supabase, user, 'mr_revise', id, { rev: (mr?.rev ?? 0) + 1 });
  revalidatePath(`/app/requisitions/${id}`);
  ok(tx('Rev {a} opened. Add the items of the new revision and send for approval.', { a: (mr?.rev ?? 0) + 1 }));
}

export async function closeMr(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { error } = await supabase.from('mr').update({ status: 'closed', ...touch() }).eq('id', id);
  if (error) fail(error);
  await audit(supabase, user, 'mr_close', id, { reason: str(f, 'reason') });
  revalidatePath(`/app/requisitions/${id}`);
  ok(tx('Requisition closed.'));
}

/** Block (note required): the requisition cannot go to approval or become an order. */
export async function toggleBlock(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, on = str(f, 'on') === '1';
  if (on && !str(f, 'block_note')) fail(tx('A block note is required.'));
  await supabase.from('mr').update({ blocked: on, block_note: on ? str(f, 'block_note') : null, ...touch() }).eq('id', id);
  await audit(supabase, user, on ? 'mr_block' : 'mr_unblock', id, { note: str(f, 'block_note') });
  revalidatePath(`/app/requisitions/${id}`);
  ok(on ? tx('Requisition blocked.') : tx('Block removed.'));
}
