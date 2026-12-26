'use server';
import { assertFresh, hakedisStamp } from '@/lib/stale';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { otherEyes } from '@/lib/approve-alone';
import { moneyIn, num, str } from '@/lib/form';
import { addDays } from '@/lib/claims';
import { creditDays } from '@/lib/pay-plan';
import { tx } from '@/lib/tx';
import { matchLine, pickTolerance } from '@/lib/match-tolerance';
import { todayIst } from '@/lib/day';

export async function saveBudgetLine(f: FormData) {
  const { supabase } = await requireActive();
  const row = { project_id: str(f, 'project_id'), wps_code: str(f, 'wps_code'), cost_code: str(f, 'cost_code'), budget_item: str(f, 'budget_item'), cost_type: str(f, 'cost_type'), description: str(f, 'description'), original_amount: moneyIn(f, 'original_amount') ?? 0, approved_changes: moneyIn(f, 'approved_changes') ?? 0, currency: str(f, 'currency') ?? 'TRY', work_code: str(f, 'work_code'), qty: num(f, 'qty'), unit: str(f, 'unit') };
  if (row.work_code) { const { data: w } = await supabase.from('work_items').select('unit').eq('code', row.work_code).maybeSingle(); if (!w) fail(tx('Common work item not defined: {work_code}. Add it under Cost → Common work items.', { work_code: row.work_code })); if (w.unit && !row.unit) row.unit = w.unit; if (w.unit && row.unit && row.unit !== w.unit) fail(tx('The unit of {work_code} is {unit}; the budget line must also be entered in {unit3}.', { work_code: row.work_code, unit: w.unit, unit3: w.unit })); }
  if (!row.project_id || !row.wps_code) fail(tx('Project and WPS are required.'));
  const id = str(f, 'id');
  const { error } = id ? await supabase.from('budget_lines').update(row).eq('id', id) : await supabase.from('budget_lines').insert(row);
  if (error) fail(error.message.includes('Budget locked') ? tx('Budget is locked: make changes with a Budget change (BCH).') : error.message);
  revalidatePath('/app/cost/budget'); revalidatePath('/app/cost');
}
export async function deleteBudgetLine(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('budget_lines').delete().eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  revalidatePath('/app/cost/budget');
}
export async function saveForecast(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('cost_forecasts').insert({ project_id: str(f, 'project_id'), wps_code: str(f, 'wps_code'), cost_code: str(f, 'cost_code'), etc_amount: moneyIn(f, 'etc_amount') ?? 0, basis: str(f, 'basis'), notes: str(f, 'notes') });
  if (error) fail(error.message);
  revalidatePath('/app/cost');
}

// Invoice: create from PO, 3-way match the lines (PO · goods receipt · invoice)
export async function createInvoice(f: FormData) {
  const { supabase } = await requireActive();
  const po_id = str(f, 'po_id');
  if (!po_id) fail(tx('Select an order.'));
  const { data: po } = await supabase.from('v_po').select('id, vendor_id, currency, status, job_no').eq('id', po_id!).single();
  if (!po || po.status !== 'approved') fail(tx('An invoice can only be entered against an approved order.'));
  const [{ data: prj }, { data: firm }] = await Promise.all([supabase.from('projects').select('id').eq('job_no', po!.job_no).maybeSingle(), supabase.from('vendors').select('payment_terms').eq('id', po!.vendor_id).maybeSingle()]);
  // No due date typed: the supplier's days of credit give it, when the card names them.
  const on = str(f, 'invoice_date'), days = creditDays(firm?.payment_terms), due = str(f, 'due_date') ?? (on && days !== null ? addDays(on, days) : null);
  const { data, error } = await supabase.from('invoices').insert({ po_id, vendor_id: po!.vendor_id, project_id: prj?.id ?? null, currency: po!.currency, invoice_no: str(f, 'invoice_no'), invoice_date: on, due_date: due, notes: str(f, 'notes') }).select('id').single();
  if (error) fail(error.code === '23505' ? tx('The same invoice number is already recorded for this vendor (duplicate invoice).') : error.message);
  // open quantity = received into warehouse − invoiced
  const { data: m } = await supabase.from('v_match').select('*').eq('po_id', po_id!);
  const rows = (m ?? []).map((x) => ({ invoice_id: data!.id, po_line_id: x.po_line_id, description: x.description, qty: Math.max(Number(x.received_qty) - Number(x.invoiced_qty), 0), unit_price: x.po_price })).filter((x) => x.qty > 0);
  if (rows.length) await supabase.from('invoice_lines').insert(rows);
  await recalcInvoice(supabase, data!.id);
  redirect(`/app/cost/invoices/${data!.id}`);
}
async function recalcInvoice(supabase: any, id: string) {
  const [{ data: inv }, { data: lines }] = await Promise.all([supabase.from('invoices').select('id, po_id, status').eq('id', id).single(), supabase.from('invoice_lines').select('po_line_id, qty, unit_price').eq('invoice_id', id)]);
  // Without an order there are no lines to match and the amount stays as entered; a rental invoice is matched with the daily slips (0148).
  if (!inv.po_id) {
    const { data: rent } = await supabase.from('eq_rental_bills').select('status').eq('invoice_id', id).maybeSingle();
    if (rent && !['approved', 'paid'].includes(inv.status)) await supabase.from('invoices').update({ status: rent.status === 'agreed' ? 'matched' : rent.status === 'objected' ? 'exception' : 'received' }).eq('id', id);
    return;
  }
  const { data: m } = await supabase.from('v_match').select('*').eq('po_id', inv.po_id);
  const { data: pl } = await supabase.from('po_lines_r').select('id, vat_pct').eq('po_id', inv.po_id);
  const { data: tol } = await supabase.from('match_tolerance').select('scope, category, price_pct, price_abs, qty_pct, qty_abs'); // 0073; empty → old rule
  let exc = false, net = 0, vat = 0;
  for (const l of lines ?? []) {
    const x = (m ?? []).find((y: any) => y.po_line_id === l.po_line_id);
    const amt = Number(l.qty) * Number(l.unit_price);
    net += amt; vat += (amt * Number((pl ?? []).find((p: any) => p.id === l.po_line_id)?.vat_pct ?? 20)) / 100;
    if (!x) { exc = true; continue; }
    // Price and quantity tolerances are separate (match_tolerance); exception if either is exceeded. Default = price 1 %, invoiced <= received.
    if (matchLine({ po_price: Number(x.po_price), invoice_price: Number(l.unit_price), received_qty: Number(x.received_qty), invoiced_qty: Number(x.invoiced_qty) }, pickTolerance(tol as any[], x.material_type)).exception) exc = true;
  }
  const status = ['approved', 'paid'].includes(inv.status) ? inv.status : exc ? 'exception' : (lines ?? []).length ? 'matched' : 'received';
  await supabase.from('invoices').update({ net_amount: net, vat_amount: vat, status }).eq('id', id);
}
export async function saveInvoiceLine(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'invoice_id')!;
  const lid = str(f, 'id');
  const { data: inv } = await supabase.from('invoices').select('status').eq('id', id).single();
  if (inv && ['approved', 'paid'].includes(inv.status)) fail(tx('Lines of an approved invoice cannot be changed.'));
  const row = { qty: num(f, 'qty') ?? 0, unit_price: num(f, 'unit_price') ?? 0 };
  const { error } = lid ? (row.qty === 0 ? await supabase.from('invoice_lines').delete().eq('id', lid) : await supabase.from('invoice_lines').update(row).eq('id', lid))
    : await supabase.from('invoice_lines').insert({ invoice_id: id, po_line_id: str(f, 'po_line_id'), description: str(f, 'description'), ...row });
  if (error) fail(error.message);
  await recalcInvoice(supabase, id);
  revalidatePath(`/app/cost/invoices/${id}`);
}
export async function setInvoiceStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, to = str(f, 'to')!;
  // The 3-way match is recalculated before approval: only approved receipts count as "received", returns to vendor are deducted (v_match, 0053).
  const { data: before } = await supabase.from('invoices').select('status').eq('id', id).single();
  if (to === 'approved' && before && !['approved', 'paid'].includes(before.status)) await recalcInvoice(supabase, id);
  const { data: inv } = await supabase.from('invoices').select('status, created_by').eq('id', id).single();
  if (to === 'approved') await otherEyes(supabase, user.id, [inv?.created_by], 'maliyet.invoices.decide', tx('Segregation of duties: the person who created the invoice cannot approve it.'));
  if (to === 'approved' && inv?.status === 'exception' && !str(f, 'reason')) fail(tx('Enter a reason to approve an invoice with exceptions (invoiced more than received, or price variance).'));
  const patch: any = { status: to };
  if (to === 'paid') patch.paid_date = str(f, 'paid_date') ?? todayIst();
  if (str(f, 'reason')) patch.notes = tx('Approval reason: {reason}', { reason: str(f, 'reason') });
  const { error } = await supabase.from('invoices').update(patch).eq('id', id);
  if (error) fail(error.message);
  if (to === 'received') await recalcInvoice(supabase, id);
  revalidatePath(`/app/cost/invoices/${id}`); revalidatePath('/app/cost/invoices');
}

// Progress payment (subcontract / service contract interim payment)
export async function createHakedis(f: FormData) {
  const { supabase } = await requireActive();
  const po_id = str(f, 'po_id')!;
  const { data: po } = await supabase.from('po').select('status, retention_pct').eq('id', po_id).single();
  if (!po || po.status !== 'approved') fail(tx('A progress payment can only be made on an approved contract/order.'));
  const { data: last } = await supabase.from('hakedis').select('id, period_no, status, vat_pct').eq('po_id', po_id).order('period_no', { ascending: false }).limit(1).maybeSingle();
  if (last && last.status === 'draft') fail(tx('Progress payment no. {period_no} is still a draft; send it for approval first.', { period_no: last.period_no }));
  const { data, error } = await supabase.from('hakedis').insert({ po_id, period_no: (last?.period_no ?? 0) + 1, period_start: str(f, 'period_start'), period_end: str(f, 'period_end'), retention_pct: po!.retention_pct ?? 0, vat_pct: last?.vat_pct ?? 20 }).select('id').single();
  if (error) fail(error.message);
  const { data: pl } = await supabase.from('po_lines_r').select('id').eq('po_id', po_id).eq('deleted', false);
  const prev = last ? (await supabase.from('hakedis_lines').select('po_line_id, cum_qty').eq('hakedis_id', last.id)).data ?? [] : [];
  await supabase.from('hakedis_lines').insert((pl ?? []).map((l) => ({ hakedis_id: data!.id, po_line_id: l.id, cum_qty: prev.find((p) => p.po_line_id === l.id)?.cum_qty ?? 0 })));
  redirect(`/app/cost/progress-payments/${data!.id}`);
}
export async function saveHakedis(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { data: h } = await supabase.from('hakedis').select('status').eq('id', id).single();
  if (h?.status !== 'draft') fail(tx('Only a draft progress payment can be changed.'));
  await assertFresh(f, () => hakedisStamp(supabase, id));
  const { data: lines } = await supabase.from('v_hakedis_lines').select('id, contract_qty, prev_qty, item_no').eq('hakedis_id', id);
  const typed = (lines ?? []).map((l) => ({ l, v: num(f, `q_${l.id}`) })).filter((x): x is { l: any; v: number } => x.v !== null);
  for (const { l, v } of typed) {
    if (v < Number(l.prev_qty)) fail(tx('Line {item_no}: cumulative quantity cannot go below the previous progress payment.', { item_no: l.item_no }));
    if (v > Number(l.contract_qty) * 1.1) fail(tx('Line {item_no}: more than 10% over the contract quantity; revise the contract (quantity increase) first.', { item_no: l.item_no }));
  }
  const { error } = await supabase.from('hakedis').update({ period_start: str(f, 'period_start'), period_end: str(f, 'period_end'), retention_pct: num(f, 'retention_pct') ?? 0, advance_deduction: moneyIn(f, 'advance_deduction') ?? 0, price_escalation: moneyIn(f, 'price_escalation') ?? 0, other_deductions: moneyIn(f, 'other_deductions') ?? 0, deduction_note: str(f, 'deduction_note'), vat_pct: num(f, 'vat_pct') ?? 20, notes: str(f, 'notes') }).eq('id', id);
  if (error) fail(error.message);
  for (const { l, v } of typed) await supabase.from('hakedis_lines').update({ cum_qty: v }).eq('id', l.id);
  revalidatePath(`/app/cost/progress-payments/${id}`);
}
export async function setHakedisStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, to = str(f, 'to')!;
  const { data: h } = await supabase.from('hakedis').select('status, created_by').eq('id', id).single();
  if (to === 'approved') await otherEyes(supabase, user.id, [h?.created_by], 'maliyet.hakedis.decide', tx('Segregation of duties: the preparer cannot approve the progress payment.'));
  const { error } = await supabase.from('hakedis').update({ status: to }).eq('id', id);
  if (error) fail(error.message);
  revalidatePath(`/app/cost/progress-payments/${id}`); revalidatePath('/app/cost/progress-payments');
}

/** Common work item (multi-level BOQ code): the parent code, if any, must be defined first; the code starts with the parent code. */
export async function saveWorkItem(f: FormData) {
  const { supabase } = await requireActive();
  const code = str(f, 'code')?.trim(), parent = str(f, 'parent_code');
  if (!code || !str(f, 'name')) fail(tx('Code and name are required.'));
  const p = parent ?? (code.includes('.') ? code.slice(0, code.lastIndexOf('.')) : null);
  if (p) { const { data: pp } = await supabase.from('work_items').select('code').eq('code', p).maybeSingle(); if (!pp) fail(tx('Parent level {a} must be defined first.', { a: p })); if (!code.startsWith(p + '.')) fail(tx('The code must start with the parent level: {a}.xx', { a: p })); }
  const { error } = await supabase.from('work_items').upsert({ code, parent_code: p, name: str(f, 'name'), unit: str(f, 'unit'), description: str(f, 'description') });
  if (error) fail(error.message);
  revalidatePath('/app/cost/work-items');
}

/** Payment (may be partial). Permission, open amount and status are checked in the database. */
export async function addPayment(f: FormData) {
  const { supabase } = await requireActive();
  const amount = moneyIn(f, 'amount');
  if (!amount || amount <= 0) fail(tx('Enter the payment amount.'));
  const { error } = await supabase.from('fin_payments').insert({ invoice_id: str(f, 'invoice_id'), hakedis_id: str(f, 'hakedis_id'), paid_on: str(f, 'paid_on') ?? todayIst(), amount, cash_account_id: str(f, 'cash_account_id') });
  if (error) fail(/row-level security/.test(error.message) ? tx('You do not have permission to record payments (Finance approval profile required).') : error.message);
  revalidatePath('/app/cost/payments');
}
