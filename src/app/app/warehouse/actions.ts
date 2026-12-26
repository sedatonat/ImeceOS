'use server';
import { tx } from '@/lib/tx';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { between, moneyIn, num, str } from '@/lib/form';
import { readNumber } from '@/lib/form-number';
import { DOC } from './meta';
import { tellSender } from '@/lib/decided';
import { fail, ok } from '@/lib/fail';
import { otherEyes } from '@/lib/approve-alone';
import { todayIst } from '@/lib/day';
import { orgPath } from '@/lib/storage-path';

/** Reserve fields that are plain text on the form (0110). */
const RESERVE_TEXT = ['buyer', 'material_type', 'equipment_brand', 'category_code', 'third_party_code', 'classification_1', 'classification_2', 'supplier_name', 'manufacturer', 'drawing_no', 'supplier_part_no', 'official_unit'];

async function canPost(supabase: any, userId: string, role: string, warehouseId: string | null) {
  if (!warehouseId || role === 'admin') return;
  const { data } = await supabase.from('warehouse_users').select('user_id').eq('warehouse_id', warehouseId);
  if (data?.length && !data.some((r: any) => r.user_id === userId)) fail(tx('You are not authorised for this warehouse (warehouse permission).'));
}

export async function createWarehouse(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('warehouses').insert({ code: str(f, 'code')!.toUpperCase(), name: str(f, 'name'), kind: str(f, 'kind') ?? 'closed', project_id: str(f, 'project_id') });
  if (error) fail(error.message);
  revalidatePath('/app/warehouse/depolar');
}
export async function addLocation(f: FormData) {
  const { supabase } = await requireActive();
  const codes = (str(f, 'codes') ?? '').split(/[,\s]+/).filter(Boolean);
  if (codes.length) await supabase.from('locations').insert(codes.map((code) => ({ warehouse_id: str(f, 'warehouse_id'), code: code.toUpperCase() })));
  revalidatePath('/app/warehouse/depolar');
}
export async function toggleWarehouseUser(f: FormData) {
  const { supabase } = await requireActive();
  const w = str(f, 'warehouse_id')!, u = str(f, 'user_id')!;
  if (str(f, 'on') === '1') await supabase.from('warehouse_users').insert({ warehouse_id: w, user_id: u });
  else await supabase.from('warehouse_users').delete().eq('warehouse_id', w).eq('user_id', u);
  revalidatePath('/app/warehouse/depolar');
}

export async function createInventoryItem(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('inventory_items').insert({
    description: str(f, 'description'), qty: num(f, 'qty') ?? 0, unit: str(f, 'unit') ?? 'EA', project_id: str(f, 'project_id'),
    item_code: str(f, 'item_code'), unit_price: num(f, 'unit_price'), currency: str(f, 'currency'), notes: str(f, 'notes'),
  });
  if (error) fail(error.message);
  revalidatePath('/app/warehouse/envanter');
}
/** Split an inventory item: moves part of it to a new item (e.g. different location / serial). */
export async function splitInventoryItem(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, part = num(f, 'qty')!;
  const { data: it } = await supabase.from('inventory_items_r').select('*').eq('id', id).single();
  if (!it || part <= 0 || part >= Number(it.qty)) fail(tx('The quantity to split must be between 0 and the item quantity.'));
  const { id: _, inv_no, created_at, ...rest } = it;
  { const { data: hit, error: dbErr } = await supabase.from('inventory_items').update({ qty: Number(it.qty) - part }).eq('id', id).eq('qty', it.qty).select('id'); if (dbErr) fail(dbErr.message); if (!hit?.length) fail(tx('Someone else changed this record while you were editing. Reload the page and enter your change again.')); }
  { const { error: dbErr } = await supabase.from('inventory_items').insert({ ...rest, qty: part, order_no: Number(it.order_no) + 0.01, notes: tx('Split from: {n}', { n: inv_no }) }); if (dbErr) fail(dbErr.message); }
  revalidatePath('/app/warehouse/envanter'); revalidatePath(`/app/warehouse/envanter/${id}`);
}

export async function createStockDoc(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const type = str(f, 'doc_type')!;
  const meta = DOC[type];
  if (!meta) fail(tx('Invalid document type.'));
  const wh = str(f, 'warehouse_id');
  await canPost(supabase, user.id, profile.role, wh);
  const doc_date = str(f, 'doc_date') ?? todayIst();
  if (doc_date < todayIst() && !str(f, 'date_reason')) fail(tx('Enter a reason for a back-dated document.'));
  if (type === 'transfer' && (!str(f, 'to_warehouse_id') || str(f, 'to_warehouse_id') === wh)) fail(tx('Select a different destination warehouse for the transfer.'));
  const { count } = await supabase.from('stock_docs').select('id', { count: 'exact', head: true }).eq('doc_type', type);
  const number = `${meta.prefix}-${String((count ?? 0) + 1).padStart(5, '0')}`;
  const rec: any = { doc_type: type, number, doc_date, warehouse_id: wh, to_warehouse_id: str(f, 'to_warehouse_id'), project_id: str(f, 'project_id'), vendor_id: str(f, 'vendor_id'), shipment_id: str(f, 'shipment_id'), invoice_no: str(f, 'invoice_no'), truck_no: str(f, 'truck_no'), delivery_note_no: str(f, 'delivery_note_no'), work_order: str(f, 'work_order'), equipment_code: str(f, 'equipment_code'), requested_by: str(f, 'requested_by'), received_by: str(f, 'received_by'), is_liquid: f.get('is_liquid') === 'on', eq_wo_number: str(f, 'eq_wo_number'), notes: str(f, 'notes'), date_reason: str(f, 'date_reason') };
  rec[meta.who] = str(f, 'person');
  // Material for a subcontractor is counted against his contract, so the contract must belong to the same project.
  const sub = ['withdrawal', 'return'].includes(type) ? str(f, 'for_po') : null;
  if (sub) {
    const { data: sc } = await supabase.from('po').select('project_id').eq('id', sub).maybeSingle();
    if (!sc || sc.project_id !== rec.project_id) fail(tx('This subcontract belongs to another project.'));
    rec.for_po = sub;
  }
  // A receipt opened from a shipment takes its project and vendor from the shipment.
  if (rec.shipment_id) {
    const { data: sh } = await supabase.from('shipments').select('project_id, vendor_id').eq('id', rec.shipment_id).maybeSingle();
    if (sh) { rec.project_id = sh.project_id ?? rec.project_id; rec.vendor_id = rec.vendor_id ?? sh.vendor_id; }
  }
  const { data, error } = await supabase.from('stock_docs').insert(rec).select('id, number').single();
  if (error) fail(error.message);
  await audit(supabase, user, 'stock_doc', data.number);
  redirect(`/app/warehouse/${data.id}`);
}

async function balance(supabase: any, item: string, wh: string) {
  // Only final (approved) documents count — same rule as the stock_balance view (0053).
  const { data } = await supabase.from('stock_balance').select('qty').eq('inventory_item_id', item).eq('warehouse_id', wh);
  return (data ?? []).reduce((s: number, r: any) => s + Number(r.qty), 0);
}

export async function addMove(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const doc_id = str(f, 'doc_id')!;
  const { data: doc } = await supabase.from('stock_docs').select('*').eq('id', doc_id).single();
  if (!doc) fail(tx('Document not found.'));
  await canPost(supabase, user.id, profile.role, doc.warehouse_id);
  const item = str(f, 'inventory_item_id')!;
  const qty = Math.abs(num(f, 'qty') ?? 0);
  if (!qty) fail(tx('Enter a quantity.'));
  const base: Record<string, any> = { doc_id, inventory_item_id: item, location_id: str(f, 'location_id'), serial_no: str(f, 'serial_no'), section: str(f, 'section'), expiry_date: str(f, 'expiry_date'), lot_no: str(f, 'lot_no'), external_ref: str(f, 'external_ref'), notes: str(f, 'notes') };
  const t = doc.doc_type as string;
  if (['withdrawal', 'debit', 'transfer', 'vendor_return'].includes(t) && !base.location_id) {
    // If no location is selected, deduct from the location in this warehouse holding the most of the item.
    const { data: rows } = await supabase.from('stock_balance').select('location_id, qty').eq('inventory_item_id', item).eq('warehouse_id', doc.warehouse_id).order('qty', { ascending: false }).limit(1);
    base.location_id = rows?.[0]?.location_id ?? null;
  }
  if (['withdrawal', 'debit', 'transfer', 'vendor_return'].includes(t)) {
    const b = await balance(supabase, item, doc.warehouse_id);
    if (qty > b) fail(tx('Not enough stock in the warehouse (available {n}).', { n: b }));
  }
  if (t === 'receipt') {
    const { data: it } = await supabase.from('inventory_summary').select('qty, received, po_id').eq('id', item).single();
    if (it?.po_id && Number(it.received) + qty > Number(it.qty)) fail(tx('Exceeds the order quantity: ordered {o}, received {r}. Open a UOS&D for the excess.', { o: Number(it.qty), r: Number(it.received) }));
  }
  if (t === 'return') {
    const ref = str(f, 'ref_move_id');
    if (!ref) fail(tx('Select which issue / custody the return is against.'));
    const { data: out } = await supabase.from('stock_moves').select('qty, location_id').eq('id', ref).single();
    if (!base.location_id) base.location_id = out?.location_id ?? null;
    const { data: back } = await supabase.from('stock_moves').select('qty').eq('ref_move_id', ref);
    const left = -Number(out?.qty ?? 0) - (back ?? []).reduce((s, r) => s + Number(r.qty), 0);
    if (qty > left) fail(tx('At most {n} can be returned from this issue.', { n: left }));
    { const { error: dbErr } = await supabase.from('stock_moves').insert({ ...base, warehouse_id: doc.warehouse_id, qty, ref_move_id: ref }); if (dbErr) fail(dbErr.message); }
  } else if (t === 'transfer') {
    const { error: dbErr } = await supabase.rpc('transfer_line', { p_doc: doc_id, p_line: { item, qty, location: base.location_id, serial_no: base.serial_no, section: base.section, expiry_date: base.expiry_date, lot_no: base.lot_no, notes: base.notes } });
    if (dbErr) fail(dbErr.message);
  } else {
    { const { error: dbErr } = await supabase.from('stock_moves').insert({ ...base, warehouse_id: doc.warehouse_id, qty: DOC[t].sign * qty }); if (dbErr) fail(dbErr.message); }
  }
  revalidatePath(`/app/warehouse/${doc_id}`);
}
export async function removeMove(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  { const { error: dbErr } = await supabase.from('stock_moves').delete().eq('ref_move_id', id); if (dbErr) fail(dbErr.message); }
  { const { error: dbErr } = await supabase.from('stock_moves').delete().eq('id', id); if (dbErr) fail(dbErr.message); }
  revalidatePath(`/app/warehouse/${str(f, 'doc_id')}`);
}

export async function createUosd(f: FormData) {
  const { supabase, user } = await requireActive();
  const { count } = await supabase.from('uosd').select('id', { count: 'exact', head: true });
  const { data, error } = await supabase.from('uosd').insert({ number: `UOSD-${String((count ?? 0) + 1).padStart(5, '0')}`, receipt_id: str(f, 'receipt_id'), opened_by: str(f, 'opened_by') ?? user.email, opening_date: str(f, 'opening_date') ?? undefined, notes: str(f, 'notes') }).select('id').single();
  if (error) fail(error.message);
  redirect(`/app/warehouse/uosd/${data.id}`);
}
export async function addUosdItem(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('uosd_items').insert({ uosd_id: str(f, 'uosd_id'), inventory_item_id: str(f, 'inventory_item_id'), uosd_type: str(f, 'uosd_type'), qty: num(f, 'qty'), notes: str(f, 'notes') });
  if (error) fail(error.message);
  revalidatePath(`/app/warehouse/uosd/${str(f, 'uosd_id')}`);
}
export async function setUosdStatus(f: FormData) {
  const { supabase } = await requireActive();
  { const { error: dbErr } = await supabase.from('uosd').update({ status: str(f, 'status') }).eq('id', str(f, 'id')!); if (dbErr) fail(dbErr.message); }
  revalidatePath(`/app/warehouse/uosd/${str(f, 'id')}`);
}

/** Bulk receipt: selected inventory items with quantity / location / serial per item, in one go. */
export async function receiveSelected(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const doc_id = str(f, 'doc_id')!;
  const { data: doc } = await supabase.from('stock_docs').select('*').eq('id', doc_id).single();
  if (!doc) fail(tx('Document not found.'));
  if (doc.status !== 'draft') fail(tx('Items cannot be added to a receipt that is out for approval.'));
  await canPost(supabase, user.id, profile.role, doc.warehouse_id);
  const ids = f.getAll('item').map(String);
  const rows: any[] = [];
  for (const id of ids) {
    const qty = num(f, 'q_' + id);
    if (!qty) continue;
    const { data: it } = await supabase.from('inventory_summary').select('qty, received, po_id, description').eq('id', id).single();
    if (it?.po_id && Number(it.received) + qty > Number(it.qty) + 1e-9) fail(tx('{item}: ordered {o}, received {r}. Open a UOS&D for the excess.', { item: it.description, o: Number(it.qty), r: Number(it.received) }));
    rows.push({ doc_id, inventory_item_id: id, warehouse_id: doc.warehouse_id, location_id: str(f, 'l_' + id), qty, serial_no: str(f, 's_' + id), section: str(f, 'b_' + id), expiry_date: str(f, 'e_' + id), lot_no: str(f, 'n_' + id) });
  }
  if (!rows.length) fail(tx('No items with a quantity.'));
  const { error } = await supabase.from('stock_moves').insert(rows);
  if (error) fail(error.message);
  await audit(supabase, user, 'receive_items', doc.number, { count: rows.length });
  redirect(`/app/warehouse/${doc_id}`);
}

/** Permanent material of a receipt that carries no delivery photo. */
async function withoutPhoto(supabase: any, id: string): Promise<any[]> {
  const [{ data: mv }, { count }] = await Promise.all([
    supabase.from('stock_moves').select('inventory_items(description, po_lines(material_type))').eq('doc_id', id),
    supabase.from('attachments').select('id', { count: 'exact', head: true }).eq('doc_type', 'stock_doc').eq('doc_id', id).eq('category', 'delivery_photo'),
  ]);
  return count ? [] : (mv ?? []).filter((m: any) => (m.inventory_items?.po_lines?.material_type ?? 'permanent') === 'permanent');
}
/** Who approves a receipt comes from the approval steps (warehouse → buyer → QC, or nobody: then it is final at once). */
async function sendReceipt(supabase: any, user: any, id: string, chain: string[]) {
  await supabase.from('stock_doc_approvals').delete().eq('doc_id', id);
  const now = new Date().toISOString();
  const { error: chErr } = await supabase.from('stock_doc_approvals').insert(chain.map((role_name, step) => ({ doc_id: id, step, role_name, approver: step === 0 ? user.id : null, decision: step === 0 ? 'approved' : 'waiting', decided_at: step === 0 ? now : null })));
  if (chErr) fail(chErr.message);
  const { error } = await supabase.from('stock_docs').update({ status: chain.length > 1 ? 'waiting' : 'approved' }).eq('id', id);
  if (error) fail(error.message);
  await audit(supabase, user, 'mrr_issue', id);
}
/** The receipt is not final until it is approved. */
export async function issueReceipt(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data: cur } = await supabase.from('stock_docs').select('status').eq('id', id).single();
  if (['waiting', 'approved'].includes(cur?.status)) fail(tx('This record has already been sent for approval. Reload the page.'));
  const { count } = await supabase.from('stock_moves').select('id', { count: 'exact', head: true }).eq('doc_id', id);
  if (!count) fail(tx('A receipt with no items cannot be submitted for approval.'));
  const chain = await (await import('@/lib/approval')).buildChain(supabase, 'receipt');
  // Whoever approves permanent material wants to see it; for consumables a delivery note copy is enough, and where nobody approves the photo is a help, not a condition.
  const perm = chain.length > 1 ? await withoutPhoto(supabase, id) : [];
  if (perm.length) fail(tx('A delivery photo is mandatory for permanent material receipts ({n} items, e.g. {item}). Upload a "Delivery photo" in the document\'s "Attachments" section.', { n: perm.length, item: perm[0].inventory_items?.description }));
  await sendReceipt(supabase, user, id, chain);
  revalidatePath(`/app/warehouse/${id}`);
}
/** "Goods arrived" on an order: the receipt, its lines, the photo and the sending in one go. Everything typed is checked before the first write. */
export async function receiveOrder(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const wh = str(f, 'warehouse_id'), doc_date = str(f, 'doc_date') ?? todayIst(), photo = f.get('photo') as File | null;
  const { data: po } = await supabase.from('po').select('id, number, status, project_id, vendor_id').eq('id', str(f, 'po_id')!).maybeSingle();
  if (po?.status !== 'approved') fail(tx('Goods are received against an approved order.'));
  if (!wh) fail(tx('Choose the warehouse.'));
  await canPost(supabase, user.id, profile.role, wh);
  if (doc_date < todayIst() && !str(f, 'date_reason')) fail(tx('Enter a reason for a back-dated document.'));
  const { data: items } = await supabase.from('inventory_summary').select('id, description, qty, received').eq('po_id', po!.id);
  const lines = (items ?? []).map((it) => ({ it, qty: num(f, 'q_' + it.id) ?? 0 })).filter((x) => x.qty);
  if (!lines.length) fail(tx('Write what arrived on at least one line.'));
  for (const { it, qty } of lines) {
    if (qty < 0) fail(tx('What arrived cannot be less than zero.'));
    if (Number(it.received) + qty > Number(it.qty) + 1e-9) fail(tx('{item}: ordered {o}, received {r}. Open a UOS&D for the excess.', { item: it.description, o: Number(it.qty), r: Number(it.received) }));
  }
  const { count } = await supabase.from('stock_docs').select('id', { count: 'exact', head: true }).eq('doc_type', 'receipt');
  const { data: doc, error } = await supabase.from('stock_docs').insert({
    doc_type: 'receipt', number: `${DOC.receipt.prefix}-${String((count ?? 0) + 1).padStart(5, '0')}`, doc_date, date_reason: str(f, 'date_reason'), warehouse_id: wh, project_id: po!.project_id, vendor_id: po!.vendor_id,
    received_by: str(f, 'received_by'), delivery_note_no: str(f, 'delivery_note_no'), invoice_no: str(f, 'invoice_no'), truck_no: str(f, 'truck_no'), notes: str(f, 'notes'),
  }).select('id, number').single();
  if (error) fail(error.message);
  const { error: mErr } = await supabase.from('stock_moves').insert(lines.map(({ it, qty }) => ({ doc_id: doc!.id, inventory_item_id: it.id, warehouse_id: wh, qty })));
  if (mErr) { await supabase.from('stock_docs').delete().eq('id', doc!.id); fail(mErr.message); }
  await audit(supabase, user, 'receive_order', doc!.number, { po: po!.number, lines: lines.length });
  if (photo?.size) {
    const path = await orgPath(supabase, `stock_doc/${doc!.id}/${Date.now()}-${photo.name.replace(/[^\w.\-]+/g, '_')}`);
    const up = await supabase.storage.from('attachments').upload(path, photo, { contentType: photo.type || 'application/octet-stream' });
    if (!up.error) await supabase.from('attachments').insert({ doc_type: 'stock_doc', doc_id: doc!.id, category: 'delivery_photo', file_name: photo.name, storage_path: path, size_bytes: photo.size, uploaded_by: user.id });
  }
  const chain = await (await import('@/lib/approval')).buildChain(supabase, 'receipt');
  if (chain.length > 1 && (await withoutPhoto(supabase, doc!.id)).length) ok(tx('Receipt {n} is written. Add the delivery photo and send it for approval.', { n: doc!.number }), `/app/warehouse/${doc!.id}`);
  await sendReceipt(supabase, user, doc!.id, chain);
  revalidatePath(`/app/orders/${po!.id}`);
  ok(chain.length > 1 ? tx('Receipt {n} is written and sent for approval.', { n: doc!.number }) : tx('Receipt {n} is written. The goods are in stock.', { n: doc!.number }), `/app/orders/${po!.id}`);
}
export async function decideReceipt(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const id = str(f, 'id')!, decision = str(f, 'decision')!;
  if (decision !== 'approved' && !str(f, 'remarks')) fail(tx('Enter a reason for rejection (missing document, damage, non-conformance…).'));
  const { data: steps } = await supabase.from('stock_doc_approvals').select('*').eq('doc_id', id).order('step');
  const next = (steps ?? []).find((s) => s.decision === 'waiting');
  if (!next) fail(tx('No pending step.'));
  const { canAct, roleLabel } = await import('@/lib/approval');
  const can = await canAct(supabase, user.id, profile.role === 'admin', next.role_name);
  if (!can.ok) fail(tx('This step belongs to the "{role}" role.', { role: roleLabel(next.role_name) }));
  const { data: hit, error: apErr } = await supabase.from('stock_doc_approvals').update({ decision, approver: user.id, decided_at: new Date().toISOString(), remarks: str(f, 'remarks') }).eq('id', next.id).select('id');
  if (apErr) fail(apErr.message);
  if (!hit?.length) fail(tx('The approval step changed in the meantime. Reload the page.'));
  const last = next.step === Math.max(...(steps ?? []).map((s) => s.step));
  // Rejection: the document returns to draft, the warehouse corrects it (loop back)
  // Before the last step the document is already "waiting"; writing it again could overwrite a later approver's result.
  if (decision !== 'approved' || last) {
    const { error: stErr } = await supabase.from('stock_docs').update({ status: decision === 'approved' ? 'approved' : 'draft' }).eq('id', id);
    if (stErr) fail(stErr.message);
  }
  if (decision !== 'approved') await supabase.from('stock_doc_approvals').delete().eq('doc_id', id);
  await audit(supabase, user, `mrr_${decision}`, id, { step: next.role_name, remarks: str(f, 'remarks') });
  if (decision !== 'approved' || last) {
    const { data: doc } = await supabase.from('stock_docs').select('number, created_by').eq('id', id).maybeSingle();
    await tellSender(supabase, user.id, { link: `/app/warehouse/${id}`, number: doc?.number ?? '', decision, remarks: str(f, 'remarks'), sender: doc?.created_by });
  }
  revalidatePath(`/app/warehouse/${id}`);
}

/** Transfer wizard confirmation: for each item deduct from the source warehouse, add to the destination warehouse/location. */
export async function completeTransfer(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const from = str(f, 'from')!, to = str(f, 'to')!;
  if (from === to) fail(tx('Source and destination warehouse cannot be the same.'));
  await canPost(supabase, user.id, profile.role, from);
  const lines = f.getAll('k').map(String).map((k) => {
    const [item, location] = k.split('|');
    return { item, location, to_location: str(f, 'tl_' + k), qty: num(f, 'q_' + k), notes: str(f, 'n_' + k), to_lot_no: str(f, 'lot_' + k), to_expiry_date: str(f, 'exp_' + k) };
  }).filter((l) => l.qty);
  const date = str(f, 'date') ?? todayIst();
  if (date < todayIst() && !str(f, 'date_reason')) fail(tx('Enter a reason for a back-dated document.'));
  // Document and lines are saved together: if one line is refused, nothing is saved.
  const { data, error } = await supabase.rpc('complete_transfer', { p_doc: { from, to, by: str(f, 'by'), notes: str(f, 'notes'), pallets: between(f, 'pallets', tx('Number of pallets / packages'), 1) ?? 1, project_id: str(f, 'project_id'), date, date_reason: str(f, 'date_reason'), mass: str(f, 'mass') === '1' }, p_lines: lines });
  if (error) fail(error.message);
  const doc = (data as { id: string; number: string }[])[0];
  await audit(supabase, user, 'transfer', doc.number);
  redirect(`/app/warehouse/${doc.id}?etiket=1`);
}

/** Weekly count: random sample of stock lines in the warehouse (default 40), counted quantity, location and label check. */
export async function createCount(f: FormData) {
  const { supabase, user } = await requireActive();
  const wh = str(f, 'warehouse_id')!, n = num(f, 'sample') ?? 40;
  const { data: stock } = await supabase.from('stock_balance').select('inventory_item_id, location_id, qty').eq('warehouse_id', wh).gt('qty', 0);
  if (!stock?.length) fail(tx('No stock in the warehouse.'));
  const sample = [...stock].sort(() => Math.random() - 0.5).slice(0, n);
  const { count } = await supabase.from('cycle_counts').select('id', { count: 'exact', head: true });
  const { data: c, error } = await supabase.from('cycle_counts').insert({ warehouse_id: wh, number: `CNT-${String((count ?? 0) + 1).padStart(5, '0')}`, counted_by: str(f, 'counted_by'), target_pct: num(f, 'target_pct') ?? 85 }).select('id').single();
  if (error) fail(error.message);
  await supabase.from('cycle_count_items').insert(sample.map((s) => ({ count_id: c.id, inventory_item_id: s.inventory_item_id, location_id: s.location_id, system_qty: s.qty })));
  await audit(supabase, user, 'count_create', c.id, { n: sample.length });
  redirect(`/app/warehouse/sayim?id=${c.id}`);
}
export async function saveCount(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'count_id')!;
  const { data: items } = await supabase.from('cycle_count_items').select('id').eq('count_id', id);
  const counted = (items ?? []).map((it) => ({ id: it.id, row: { counted_qty: num(f, 'c_' + it.id), location_ok: f.get('lo_' + it.id) === 'on', label_ok: f.get('la_' + it.id) === 'on', notes: str(f, 'n_' + it.id) } }));
  for (const it of counted) await supabase.from('cycle_count_items').update(it.row).eq('id', it.id);
  // "Save and close" submits the count for approval; closing (and difference adjustment) needs approval by a different person.
  if (str(f, 'close') === '1') {
    const { error } = await supabase.from('cycle_counts').update({ status: 'counted' }).eq('id', id);
    if (error) fail(error.message);
  }
  revalidatePath('/app/warehouse/sayim');
}
/** Count approval: someone other than the opener / counter approves. On approval the database writes an approved adjustment document (ADJ) for differences; if returned the count reopens. */
export async function decideCount(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'count_id')!;
  const ok = str(f, 'decision') === 'approved';
  const { data: c } = await supabase.from('cycle_counts').select('status, created_by, submitted_by').eq('id', id).single();
  if (c?.status !== 'counted') fail(tx('Only a count submitted for approval can be approved / returned.'));
  if (ok) await otherEyes(supabase, user.id, [c?.created_by, c?.submitted_by], 'warehouse.stock_doc_approvals.decide', tx('Segregation of duties: whoever opened / counted cannot approve.'));
  const { error } = await supabase.from('cycle_counts').update({ status: ok ? 'closed' : 'open' }).eq('id', id);
  if (error) fail(error.message);
  await audit(supabase, user, ok ? 'count_approve' : 'count_return', id);
  revalidatePath('/app/warehouse/sayim');
}
export async function saveMinStock(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const row: any = { warehouse_id: str(f, 'warehouse_id'), stock_code: str(f, 'stock_code'), description: str(f, 'description'), unit: str(f, 'unit') ?? 'EA', min_qty: num(f, 'min_qty'), reorder_qty: num(f, 'reorder_qty'), lead_days: num(f, 'lead_days') ?? 14, daily_usage: num(f, 'daily_usage') ?? 0, policy: str(f, 'policy') ?? 'fixed', cover_days: num(f, 'cover_days') ?? 30, material_group: str(f, 'material_group'), auto_mr: f.get('auto_mr') === 'on', ordering_cost: moneyIn(f, 'ordering_cost'), holding_pct: num(f, 'holding_pct'), holding_cost: num(f, 'holding_cost'), abc_override: ['A', 'B', 'C'].includes(str(f, 'abc_override') ?? '') ? str(f, 'abc_override') : null };
  if (id) row.status = 'draft'; // cost approval is needed again when parameters change
  const { error } = id ? await supabase.from('min_stock').update(row).eq('id', id) : await supabase.from('min_stock').insert(row);
  if (error) fail(error.message);
  revalidatePath('/app/warehouse/minimum');
}
/** Cost unit approval: the rule takes effect after financial control. Its author cannot approve. */
export async function approveMinStock(f: FormData) {
  const { supabase, user } = await requireActive();
  const { data: r } = await supabase.from('min_stock').select('requested_by').eq('id', str(f, 'id')!).single();
  await otherEyes(supabase, user.id, [r?.requested_by], 'maliyet.fin_budget_changes.change', tx('Segregation of duties: whoever defined the rule cannot approve it (the cost unit approves).'));
  const { error } = await supabase.from('min_stock').update({ status: str(f, 'to') === 'approved' ? 'approved' : 'draft', approved_by: user.id, approved_at: new Date().toISOString() }).eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  revalidatePath('/app/warehouse/minimum');
}
/** Collects approved rules below the reorder point by material group and opens a draft MR. */
export async function createReorderMr(f: FormData) {
  const { supabase, user } = await requireActive();
  const wid = str(f, 'warehouse_id')!;
  const ids = f.getAll('rid').map(String);
  if (!ids.length) fail(tx('Select at least one item for the MR.'));
  const [{ data: wh }, { data: rules }] = await Promise.all([supabase.from('warehouses').select('project_id, code').eq('id', wid).single(), supabase.from('min_stock').select('*').in('id', ids)]);
  if (!wh?.project_id) fail(tx('The warehouse has no project defined.'));
  if ((rules ?? []).some((r) => r.status !== 'approved')) fail(tx('An MR can only be opened from cost-approved rules.'));
  const qty = new Map((rules ?? []).map((r) => [r.id, readNumber(str(f, 'q_' + r.id)) ?? Number(r.reorder_qty ?? 1)]));
  if ([...qty.values()].some((q) => !(q > 0))) fail(tx('The quantity must be greater than zero.'));
  const { data: mr, error } = await supabase.from('mr').insert({ project_id: wh!.project_id, originator: user.id, division: '200', mr_type: 'MR', commodity: 'GEN', title: `${tx('Minimum stock replenishment')} · ${wh!.code} · ${todayIst()}`, remarks: tx('Created from the minimum stock module'), urgency: 'normal' }).select('id').single();
  if (error) fail(error.message);
  const lines = (rules ?? []).map((r, i) => ({ mr_id: mr!.id, item_no: i + 1, description: r.description, stock_code: r.stock_code, unit: r.unit, qty: qty.get(r.id), material_type: 'consumable', notes: r.material_group ? tx('Material group: {g}', { g: r.material_group }) : null }));
  const { error: e2 } = await supabase.from('mr_lines').insert(lines);
  if (e2) fail(e2.message);
  await supabase.from('min_stock').update({ last_mr_id: mr!.id }).in('id', ids);
  redirect(`/app/requisitions/${mr!.id}`);
}
/** One-click apply of a suggestion (min = safety stock, or derived daily usage). Like any edit, the rule needs cost approval again. */
export async function applyMinSuggestion(f: FormData) {
  const { supabase } = await requireActive();
  // Either id / field / value fields, or one button value "id|field|value" (used inside the rules table form).
  const [bid, bfield, bvalue] = (str(f, 'apply') ?? '').split('|');
  const field = bfield || str(f, 'field'), value = bvalue ? Number(bvalue) : num(f, 'value'), id = bid || str(f, 'id');
  if (!id || !(field === 'min_qty' || field === 'daily_usage') || value === null || !Number.isFinite(value) || value < 0) fail(tx('Invalid suggestion.'));
  const { error } = await supabase.from('min_stock').update({ [field!]: value, status: 'draft' }).eq('id', id!);
  if (error) fail(error.message);
  revalidatePath('/app/warehouse/minimum');
}
/** Company planning defaults (ordering cost, holding rate, service levels by ABC class, count intervals). Organisation admin only (RLS). */
export async function saveStockSettings(f: FormData) {
  const { supabase } = await requireActive();
  const row: any = { ordering_cost: moneyIn(f, 'ordering_cost'), holding_pct: num(f, 'holding_pct'), service_a: num(f, 'service_a') ?? 98, service_b: num(f, 'service_b') ?? 95, service_c: num(f, 'service_c') ?? 90, count_days_a: num(f, 'count_days_a') ?? 30, count_days_b: num(f, 'count_days_b') ?? 91, count_days_c: num(f, 'count_days_c') ?? 365, dead_days: num(f, 'dead_days') ?? 180, updated_at: new Date().toISOString() };
  const { data: org } = await supabase.rpc('current_org');
  const { error } = await supabase.from('wh_stock_settings').upsert({ org_id: org, ...row });
  if (error) fail(error.message);
  revalidatePath('/app/warehouse/minimum');
}
export async function deleteMinStock(f: FormData) {
  const { supabase } = await requireActive();
  await supabase.from('min_stock').delete().eq('id', str(f, 'id')!);
  revalidatePath('/app/warehouse/minimum');
}
/** Attach / detach an inventory item to a PO line. When attached the vendor comes from the PO. */
export async function linkInventory(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, pl = str(f, 'po_line_id');
  if (pl) {
    const { data: l } = await supabase.from('po_lines_r').select('po_id, po(vendor_id, project_id)').eq('id', pl).single();
    await supabase.from('inventory_items').update({ po_line_id: pl, po_id: l!.po_id, vendor_id: (l as any).po?.vendor_id, project_id: (l as any).po?.project_id }).eq('id', id);
  } else await supabase.from('inventory_items').update({ po_line_id: null, po_id: null }).eq('id', id);
  await audit(supabase, user, pl ? 'inv_attach' : 'inv_detach', id);
  revalidatePath(`/app/warehouse/envanter/${id}`);
}
export async function updateInventory(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { data: s } = await supabase.from('inventory_summary').select('received').eq('id', id).single();
  const patch: any = { description: str(f, 'description'), weight_coef: num(f, 'weight_coef') ?? 1, stock_code: str(f, 'stock_code'), item_code: str(f, 'item_code'), tag_no: str(f, 'tag_no'), notes: str(f, 'notes'), info1: str(f, 'info1') };
  // Only write fields the form really sends: a missing box must not clear the stored value.
  for (const k of ['info2', 'info3', 'info4', 'unit', 'project_id', 'vendor_id', 'currency', ...RESERVE_TEXT]) if (f.has(k)) patch[k] = str(f, k);
  for (const k of ['official_qty', 'unit_price']) if (f.has(k)) patch[k] = num(f, k);
  if (f.has('has_groups')) { const g = f.getAll('group_codes').map(String).filter(Boolean); patch.group_codes = g.length ? g : null; }
  if (patch.unit === null) delete patch.unit;
  if (!Number(s?.received)) patch.qty = num(f, 'qty');
  else if (num(f, 'qty') !== null && num(f, 'qty') !== undefined) { /* quantity is locked after receipt */ }
  const { error } = await supabase.from('inventory_items').update(patch).eq('id', id);
  if (error) fail(error.message);
  revalidatePath(`/app/warehouse/envanter/${id}`);
}

/** Waiting at the gate: arrival and entry time of the vendor truck (evidence against demurrage invoices). */
export async function setGateTimes(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const a = str(f, 'gate_arrived_at'), e = str(f, 'gate_entered_at');
  if (a && e && e < a) fail(tx('Entry cannot be before arrival at the gate.'));
  // The box holds Turkish local time (UTC+3, no daylight saving).
  const tr = (v: string | null) => (v ? `${v}+03:00` : null);
  const { error } = await supabase.from('stock_docs').update({ gate_arrived_at: tr(a), gate_entered_at: tr(e), free_minutes: num(f, 'free_minutes'), truck_no: str(f, 'truck_no') ?? undefined }).eq('id', id);
  if (error) fail(error.message);
  revalidatePath(`/app/warehouse/${id}`);
}
