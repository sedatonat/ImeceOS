'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { otherEyes } from '@/lib/approve-alone';
import { between, moneyIn, num, str } from '@/lib/form';
import { readNumber } from '@/lib/form-number';
import { parseMoney } from '@/lib/number';
import { loadCost, loadRevenue, rollup, totals, wip, ADJ_TR, thisMonth, billingCalc, billingOpts, escalationCalc, escWeights, type EscW } from '@/lib/finance';
import { tx, uiLocale } from '@/lib/tx';
import { todayIst } from '@/lib/day';

const R = (...p: string[]) => p.forEach((x) => revalidatePath(x));
const now = () => new Date().toISOString();
async function nextNo(supabase: any, project: string, prefix: string, width = 4) {
  const { data, error } = await supabase.rpc('fin_next', { p_project: project, p_prefix: prefix, p_width: width });
  if (error) fail(error.message);
  return data as string;
}
/** Repeating rows in the form: wps_0, amount_0 … */
function rows(f: FormData, keys: string[], max = 12) {
  const out: Record<string, string | number | null>[] = [];
  for (let i = 0; i < max; i++) {
    const r: Record<string, string | number | null> = {};
    for (const k of keys) { const raw = str(f, `${k}_${i}`); r[k] = /amount|rom_|revenue|cost_amount|qty|price/.test(k) ? num(f, `${k}_${i}`) : raw; }
    if (r.wps_code) out.push(r);
  }
  return out;
}
const sod = (supabase: Parameters<typeof otherEyes>[0], userId: string, createdBy: string | null | undefined, perm: string, what: string) => otherEyes(supabase, userId, [createdBy], perm, tx('Segregation of duties: {what} cannot be approved by its preparer.', { what }));

// ───────── Settings and budget lock ─────────
export async function saveFinSettings(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!;
  const { error } = await supabase.from('fin_settings').upsert({ project_id, currency: str(f, 'currency') ?? 'TRY', contingency_wps: str(f, 'contingency_wps'), client_name: str(f, 'client_name'), retention_pct: num(f, 'retention_pct') ?? 5, advance_pct: num(f, 'advance_pct') ?? 0, vat_pct: num(f, 'vat_pct') ?? 20, updated_at: now() });
  if (error) fail(error.message);
  R('/app/cost/settings');
}
/** Company-wide reporting currency (C-17) — admin only. */
export async function saveCompanyCurrency(f: FormData) {
  const { supabase, profile } = await requireActive();
  if (profile.role !== 'admin') fail(tx('Only an admin changes the company reporting currency.'));
  const cur = (str(f, 'reporting_currency') ?? '').toUpperCase();
  if (!/^[A-Z]{3}$/.test(cur)) fail(tx('Currency must be a 3-letter ISO code (EUR, USD…).'));
  const fx_mode = str(f, 'fx_mode') === 'period' ? 'period' : 'current';
  const { error } = await supabase.from('fin_company_settings').upsert({ id: true, reporting_currency: cur, fx_mode, invoice_object_days: between(f, 'invoice_object_days', tx('Days to object to an invoice'), 1, 60) ?? 8, updated_at: now() }, { onConflict: 'org_id,id' });
  if (error) fail(error.message);
  R('/app/cost/settings');
}
export async function setBudgetLock(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const project_id = str(f, 'project_id')!, lock = str(f, 'lock') === '1';
  if (!lock && profile.role !== 'admin') fail(tx('Only an admin can unlock the budget.'));
  const { error } = await supabase.from('fin_settings').upsert({ project_id, budget_locked: lock, locked_at: lock ? now() : null, locked_by: lock ? user.id : null, updated_at: now() });
  if (error) fail(error.message);
  R('/app/cost/budget', '/app/cost');
}

// ───────── Budget change (BCH) ─────────
export async function createBudgetChange(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!, kind = str(f, 'kind') ?? 'transfer';
  const lines = rows(f, ['wps_code', 'cost_type', 'amount', 'note']).filter((l) => Number(l.amount));
  if (!str(f, 'title')) fail(tx('Title is required.'));
  if (!lines.length) fail(tx('Enter at least one line (WPS + amount).'));
  const sum = lines.reduce((a, l) => a + Number(l.amount), 0);
  if ((kind === 'transfer' || kind === 'contingency') && Math.abs(sum) > 0.5) fail(tx('For transfers and contingency use the lines must total 0 (currently {a}).', { a: sum.toLocaleString(uiLocale()) }));
  const number = await nextNo(supabase, project_id, 'BCH');
  const { data, error } = await supabase.from('fin_budget_changes').insert({ project_id, number, title: str(f, 'title'), kind, reason: str(f, 'reason'), event_id: str(f, 'event_id'), status: str(f, 'submit') ? 'pending' : 'draft' }).select('id').single();
  if (error) fail(error.message);
  const { error: e2 } = await supabase.from('fin_budget_change_lines').insert(lines.map((l) => ({ change_id: data!.id, wps_code: l.wps_code, cost_type: l.cost_type || null, amount: l.amount, note: l.note })));
  if (e2) fail(e2.message);
  R('/app/cost/budget', '/app/cost');
  redirect(`/app/cost/budget?p=${project_id}&sekme=degisiklik`);
}
export async function setBudgetChangeStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, to = str(f, 'to')!;
  const { data: c } = await supabase.from('fin_budget_changes').select('status, created_by').eq('id', id).single();
  if (!c) fail(tx('No record.'));
  if (to === 'approved') { if (c!.status !== 'pending') fail(tx('Only a change pending approval can be approved.')); await sod(supabase, user.id, c!.created_by, 'maliyet.fin_budget_changes.change', tx('a budget change')); }
  const patch: any = { status: to };
  if (to === 'approved') { patch.approved_by = user.id; patch.approved_at = now(); }
  const { error } = await supabase.from('fin_budget_changes').update(patch).eq('id', id);
  if (error) fail(error.message);
  R('/app/cost/budget', '/app/cost', '/app/cost/general');
}

// ───────── Change event (CE) ─────────
export async function createChangeEvent(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!;
  if (!str(f, 'title')) fail(tx('Title is required.'));
  const number = await nextNo(supabase, project_id, 'CE');
  const { data, error } = await supabase.from('fin_change_events').insert({ project_id, number, title: str(f, 'title'), origin: str(f, 'origin') ?? 'SITE', origin_ref: str(f, 'origin_ref'), scope: str(f, 'scope') ?? 'tbd', ce_type: str(f, 'ce_type') ?? 'owner_change', description: str(f, 'description') }).select('id').single();
  if (error) fail(error.message);
  const lines = rows(f, ['wps_code', 'cost_type', 'description', 'po_id', 'rom_cost', 'rom_revenue']);
  if (lines.length) await supabase.from('fin_change_event_lines').insert(lines.map((l) => ({ event_id: data!.id, wps_code: l.wps_code, cost_type: l.cost_type || null, description: l.description, po_id: l.po_id || null, rom_cost: l.rom_cost ?? 0, rom_revenue: l.rom_revenue ?? 0 })));
  redirect(`/app/cost/changes/${data!.id}`);
}
export async function saveEventLine(f: FormData) {
  const { supabase } = await requireActive();
  const event_id = str(f, 'event_id')!, id = str(f, 'id');
  if (str(f, 'delete') && id) { await supabase.from('fin_change_event_lines').delete().eq('id', id); R(`/app/cost/changes/${event_id}`); return; }
  const row = { event_id, wps_code: str(f, 'wps_code'), cost_type: str(f, 'cost_type'), description: str(f, 'description'), po_id: str(f, 'po_id'), rom_cost: moneyIn(f, 'rom_cost') ?? 0, rom_revenue: moneyIn(f, 'rom_revenue') ?? 0 };
  if (!row.wps_code) fail(tx('WPS is required.'));
  const { error } = id ? await supabase.from('fin_change_event_lines').update(row).eq('id', id) : await supabase.from('fin_change_event_lines').insert(row);
  if (error) fail(error.message);
  R(`/app/cost/changes/${event_id}`, '/app/cost/changes');
}
export async function updateChangeEvent(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const patch: any = {};
  for (const k of ['title', 'origin', 'origin_ref', 'scope', 'ce_type', 'description', 'status']) { const v = str(f, k); if (v !== null) patch[k] = v; }
  const { error } = await supabase.from('fin_change_events').update(patch).eq('id', id);
  if (error) fail(error.message);
  R(`/app/cost/changes/${id}`, '/app/cost/changes');
}
/** Client change (PCO) from an event: out-of-scope lines with revenue + cost; an in-scope event does not go to the client. */
export async function createPcoFromEvent(f: FormData) {
  const { supabase } = await requireActive();
  const event_id = str(f, 'event_id')!;
  const { data: ev } = await supabase.from('fin_change_events').select('*, fin_change_event_lines(*)').eq('id', event_id).single();
  if (!ev) fail(tx('No event.'));
  if (ev!.scope === 'in') fail(tx('An in-scope event is not priced to the client; open a budget change (BCH) or subcontractor change (CCO).'));
  const contract_id = str(f, 'contract_id') ?? (await supabase.from('fin_prime_contracts').select('id').eq('project_id', ev!.project_id).order('number').limit(1).maybeSingle()).data?.id;
  if (!contract_id) fail(tx('First define a client contract on the Contracts page.'));
  const number = await nextNo(supabase, ev!.project_id, 'PCO');
  const { data, error } = await supabase.from('fin_prime_cos').insert({ project_id: ev!.project_id, contract_id, event_id, number, title: ev!.title }).select('id').single();
  if (error) fail(error.message);
  const ls = (ev!.fin_change_event_lines ?? []) as any[];
  if (ls.length) await supabase.from('fin_prime_co_lines').insert(ls.map((l) => ({ co_id: data!.id, wps_code: l.wps_code, cost_type: l.cost_type, description: l.description, revenue_amount: l.rom_revenue, cost_amount: l.rom_cost })));
  R(`/app/cost/changes/${event_id}`, '/app/cost/contracts');
  redirect(`/app/cost/contracts?p=${ev!.project_id}&co=${data!.id}`);
}
/** Subcontractor/vendor change (CCO) from an event: lines tied to the chosen contract (all lines if none). */
export async function createCcoFromEvent(f: FormData) {
  const { supabase } = await requireActive();
  const event_id = str(f, 'event_id')!, po_id = str(f, 'po_id');
  if (!po_id) fail(tx('Select a contract / order.'));
  const { data: ev } = await supabase.from('fin_change_events').select('*, fin_change_event_lines(*)').eq('id', event_id).single();
  if (!ev) fail(tx('No event.'));
  const all = (ev!.fin_change_event_lines ?? []) as any[];
  const ls = all.some((l) => l.po_id === po_id) ? all.filter((l) => l.po_id === po_id) : all.filter((l) => !l.po_id);
  const number = await nextNo(supabase, ev!.project_id, 'CCO');
  const { data, error } = await supabase.from('fin_commitment_cos').insert({ project_id: ev!.project_id, po_id, event_id, number, title: ev!.title }).select('id').single();
  if (error) fail(error.message);
  if (ls.length) await supabase.from('fin_commitment_co_lines').insert(ls.map((l) => ({ co_id: data!.id, wps_code: l.wps_code, cost_type: l.cost_type, description: l.description, amount: l.rom_cost })));
  R(`/app/cost/changes/${event_id}`, '/app/cost/contracts');
  redirect(`/app/cost/contracts?p=${ev!.project_id}&sekme=taahhut&cco=${data!.id}`);
}
/** Budget change from an event: in scope / contingency — line costs are transferred from the contingency WPS. */
export async function createBchFromEvent(f: FormData) {
  const { supabase } = await requireActive();
  const event_id = str(f, 'event_id')!;
  const { data: ev } = await supabase.from('fin_change_events').select('*, fin_change_event_lines(*)').eq('id', event_id).single();
  if (!ev) fail(tx('No event.'));
  const { data: st } = await supabase.from('fin_settings').select('contingency_wps').eq('project_id', ev!.project_id).maybeSingle();
  const ls = ((ev!.fin_change_event_lines ?? []) as any[]).filter((l) => Number(l.rom_cost));
  if (!ls.length) fail(tx('The event has no line with a cost amount.'));
  const fromCont = !!st?.contingency_wps && ev!.scope !== 'out';
  const number = await nextNo(supabase, ev!.project_id, 'BCH');
  const { data, error } = await supabase.from('fin_budget_changes').insert({ project_id: ev!.project_id, number, title: `${ev!.number} · ${ev!.title}`, kind: fromCont ? 'contingency' : 'scope', reason: tx('Change event {number}', { number: ev!.number }), event_id, status: 'draft' }).select('id').single();
  if (error) fail(error.message);
  const lines = ls.map((l) => ({ change_id: data!.id, wps_code: l.wps_code, cost_type: l.cost_type, amount: l.rom_cost, note: l.description }));
  if (fromCont) lines.push({ change_id: data!.id, wps_code: st!.contingency_wps!, cost_type: null, amount: -ls.reduce((a, l) => a + Number(l.rom_cost), 0), note: tx('From contingency') });
  await supabase.from('fin_budget_change_lines').insert(lines);
  redirect(`/app/cost/budget?p=${ev!.project_id}&sekme=degisiklik`);
}

// ───────── Client contract, SOV, PCO ─────────
export async function savePrimeContract(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  // price escalation weights: each line "code;name;weight;base index"
  const weights: EscW[] = String(f.get('escalation_weights') ?? '').split(/\r?\n/).map((l) => l.split(/\t|;/).map((x) => x.trim())).filter((c) => c[0])
    .map(([code, name, w, b]) => ({ code, name: name || code, weight: readNumber(w) ?? 0, base: readNumber(b) ?? 0 }));
  const escOn = f.get('escalation_enabled') === 'on';
  if (escOn) {
    if (!weights.length) fail(tx('With price escalation on, enter at least one index line (code;name;weight;base index).'));
    if (weights.some((w) => !(w.weight > 0) || !(w.base > 0))) fail(tx('Weight and base index must be positive on every index line.'));
    const sw = weights.reduce((a, w) => a + w.weight, 0);
    if (Math.abs(sw - 1) > 0.001) fail(tx('Index weights must total 1 (currently {a}).', { a: sw.toFixed(3) }));
  }
  const row = { project_id: str(f, 'project_id'), number: str(f, 'number') ?? 'PC-01', title: str(f, 'title') ?? tx('Prime contract'), client_name: str(f, 'client_name'), currency: str(f, 'currency') ?? 'TRY', retention_pct: num(f, 'retention_pct') ?? 5, advance_amount: moneyIn(f, 'advance_amount') ?? 0, vat_pct: num(f, 'vat_pct') ?? 20, payment_days: num(f, 'payment_days') ?? 30, start_date: str(f, 'start_date'), end_date: str(f, 'end_date'),
    escalation_enabled: escOn, escalation_b: num(f, 'escalation_b') ?? 0.9, escalation_weights: weights, withholding_enabled: f.get('withholding_enabled') === 'on', withholding_pct: num(f, 'withholding_pct') ?? 3,
    vat_wh_enabled: f.get('vat_wh_enabled') === 'on', vat_wh_num: num(f, 'vat_wh_num') ?? 4, vat_wh_den: num(f, 'vat_wh_den') ?? 10 };
  if (row.vat_wh_enabled && !(row.vat_wh_den > 0 && row.vat_wh_num >= 0 && row.vat_wh_num <= row.vat_wh_den)) fail(tx('The VAT withholding rate must be entered as numerator/denominator (e.g. 4/10).'));
  const { error } = id ? await supabase.from('fin_prime_contracts').update(row).eq('id', id) : await supabase.from('fin_prime_contracts').insert(row);
  if (error) fail(error.message);
  R('/app/cost/contracts');
}
export async function saveSovLine(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id'), contract_id = str(f, 'contract_id')!;
  if (str(f, 'delete') && id) {
    const { count } = await supabase.from('fin_client_billing_lines').select('id', { count: 'exact', head: true }).eq('sov_id', id).gt('cum_pct', 0);
    if (count) fail(tx('This SOV line has been used in a progress payment; it cannot be deleted.'));
    await supabase.from('fin_prime_sov').delete().eq('id', id); R('/app/cost/contracts'); return;
  }
  const qty = num(f, 'qty'), up = num(f, 'unit_price');
  const amount = moneyIn(f, 'amount') ?? (qty !== null && up !== null ? qty * up : 0);
  const row = { contract_id, code: str(f, 'code'), description: str(f, 'description'), wps_code: str(f, 'wps_code'), qty, unit: str(f, 'unit'), unit_price: up, amount, sort: num(f, 'sort') ?? 0 };
  if (!row.code || !row.description) fail(tx('Code and description are required.'));
  const { error } = id ? await supabase.from('fin_prime_sov').update(row).eq('id', id) : await supabase.from('fin_prime_sov').insert(row);
  if (error) fail(error.message);
  R('/app/cost/contracts');
}
export async function createPco(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!, contract_id = str(f, 'contract_id');
  if (!contract_id || !str(f, 'title')) fail(tx('Contract and title are required.'));
  const number = await nextNo(supabase, project_id, 'PCO');
  const { data, error } = await supabase.from('fin_prime_cos').insert({ project_id, contract_id, number, title: str(f, 'title'), schedule_days: num(f, 'schedule_days') ?? 0 }).select('id').single();
  if (error) fail(error.message);
  const ls = rows(f, ['wps_code', 'cost_type', 'description', 'revenue_amount', 'cost_amount']);
  if (ls.length) await supabase.from('fin_prime_co_lines').insert(ls.map((l) => ({ co_id: data!.id, wps_code: l.wps_code, cost_type: l.cost_type || null, description: l.description, revenue_amount: l.revenue_amount ?? 0, cost_amount: l.cost_amount ?? 0 })));
  redirect(`/app/cost/contracts?p=${project_id}&co=${data!.id}`);
}
export async function saveCoLine(f: FormData) {
  const { supabase } = await requireActive();
  const kind = str(f, 'kind'), co_id = str(f, 'co_id')!, id = str(f, 'id');
  const tbl = kind === 'cco' ? 'fin_commitment_co_lines' : 'fin_prime_co_lines';
  const head = kind === 'cco' ? 'fin_commitment_cos' : 'fin_prime_cos';
  const { data: h } = await supabase.from(head).select('status').eq('id', co_id).single();
  if (h && !['draft'].includes(h.status)) fail(tx('Only a draft change can be edited.'));
  if (str(f, 'delete') && id) { await supabase.from(tbl).delete().eq('id', id); R('/app/cost/contracts'); return; }
  const row: any = { co_id, wps_code: str(f, 'wps_code'), cost_type: str(f, 'cost_type'), description: str(f, 'description') };
  if (kind === 'cco') row.amount = moneyIn(f, 'amount') ?? 0; else { row.revenue_amount = moneyIn(f, 'revenue_amount') ?? 0; row.cost_amount = moneyIn(f, 'cost_amount') ?? 0; }
  if (!row.wps_code) fail(tx('WPS is required.'));
  const { error } = id ? await supabase.from(tbl).update(row).eq('id', id) : await supabase.from(tbl).insert(row);
  if (error) fail(error.message);
  R('/app/cost/contracts');
}
/** PCO status: draft → submitted → (negotiation) → approved / rejected. On approval revenue lines are added to the SOV (billed on progress payments). */
export async function setPcoStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, to = str(f, 'to')!;
  const { data: c } = await supabase.from('fin_prime_cos').select('*, fin_prime_co_lines(*)').eq('id', id).single();
  if (!c) fail(tx('No record.'));
  const patch: any = { status: to };
  if (to === 'submitted') patch.submitted_at = now();
  if (to === 'approved') {
    if (!['submitted', 'pending'].includes(c!.status)) fail(tx('Submit to the client first.'));
    if (c!.hold_condition) fail(tx('This change is on hold: {c}. Lift the hold first.', { c: c!.hold_condition }));   // checked before the SOV lines are written
    patch.approved_at = now(); patch.approved_by = user.id;
    const ls = ((c!.fin_prime_co_lines ?? []) as any[]).filter((l) => Number(l.revenue_amount));
    if (ls.length) await supabase.from('fin_prime_sov').insert(ls.map((l, i) => ({ contract_id: c!.contract_id, co_id: id, code: `${c!.number}.${i + 1}`, description: l.description ?? c!.title, wps_code: l.wps_code, amount: l.revenue_amount, sort: 1000 + i })));
  }
  if (c!.status === 'approved' && to !== 'approved') {
    const { count } = await supabase.from('fin_client_billing_lines').select('id, fin_prime_sov!inner(co_id)', { count: 'exact', head: true }).eq('fin_prime_sov.co_id', id).gt('cum_pct', 0);
    if (count) fail(tx('The SOV lines of this change have been billed on a progress payment; it cannot be reverted.'));
    await supabase.from('fin_prime_sov').delete().eq('co_id', id);
  }
  const { error } = await supabase.from('fin_prime_cos').update(patch).eq('id', id);
  if (error) fail(error.message);
  R('/app/cost/contracts', '/app/cost', '/app/cost/general');
}

// ───────── Commitment change (CCO) ─────────
export async function createCco(f: FormData) {
  const { supabase } = await requireActive();
  const po_id = str(f, 'po_id');
  if (!po_id || !str(f, 'title')) fail(tx('Contract and title are required.'));
  const { data: po } = await supabase.from('po').select('project_id, status').eq('id', po_id!).single();
  if (!po || !['approved', 'closed'].includes(po.status)) fail(tx('A change can only be opened on an approved contract/order.'));
  const number = await nextNo(supabase, po!.project_id, 'CCO');
  const { data, error } = await supabase.from('fin_commitment_cos').insert({ project_id: po!.project_id, po_id, number, title: str(f, 'title') }).select('id').single();
  if (error) fail(error.message);
  const ls = rows(f, ['wps_code', 'cost_type', 'description', 'amount']);
  if (ls.length) await supabase.from('fin_commitment_co_lines').insert(ls.map((l) => ({ co_id: data!.id, wps_code: l.wps_code, cost_type: l.cost_type || null, description: l.description, amount: l.amount ?? 0 })));
  redirect(`/app/cost/contracts?p=${po!.project_id}&sekme=taahhut&cco=${data!.id}`);
}
export async function setCcoStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, to = str(f, 'to')!;
  const { data: c } = await supabase.from('fin_commitment_cos').select('status, created_by').eq('id', id).single();
  if (!c) fail(tx('No record.'));
  if (to === 'approved') { if (c!.status !== 'pending') fail(tx('Send for approval first.')); await sod(supabase, user.id, c!.created_by, 'maliyet.hakedis.decide', tx('a commitment change')); }
  const { error } = await supabase.from('fin_commitment_cos').update({ status: to, ...(to === 'approved' ? { approved_at: now(), approved_by: user.id } : {}) }).eq('id', id);
  if (error) fail(error.message);
  R('/app/cost/contracts', '/app/cost', '/app/cost/general');
}

// ───────── Client progress payment (IPA) ─────────
export async function createClientBilling(f: FormData) {
  const { supabase } = await requireActive();
  const contract_id = str(f, 'contract_id')!;
  const { data: k } = await supabase.from('fin_prime_contracts').select('retention_pct, vat_pct, project_id').eq('id', contract_id).single();
  const { data: last } = await supabase.from('fin_client_billings').select('id, period_no, status').eq('contract_id', contract_id).order('period_no', { ascending: false }).limit(1).maybeSingle();
  if (last && ['draft', 'submitted'].includes(last.status)) fail(tx('Progress payment no. {period_no} is not approved yet; finalise it first.', { period_no: last.period_no }));
  const { data, error } = await supabase.from('fin_client_billings').insert({ contract_id, period_no: (last?.period_no ?? 0) + 1, period_end: str(f, 'period_end') ?? todayIst(), retention_pct: k?.retention_pct ?? 5, vat_pct: k?.vat_pct ?? 20 }).select('id').single();
  if (error) fail(error.message);
  const { data: sov } = await supabase.from('fin_prime_sov').select('id').eq('contract_id', contract_id);
  const prev = last ? (await supabase.from('fin_client_billing_lines').select('sov_id, cum_pct').eq('billing_id', last.id)).data ?? [] : [];
  await supabase.from('fin_client_billing_lines').insert((sov ?? []).map((s) => ({ billing_id: data!.id, sov_id: s.id, cum_pct: prev.find((p) => p.sov_id === s.id)?.cum_pct ?? 0 })));
  redirect(`/app/cost/client-payments/${data!.id}`);
}
export async function saveClientBilling(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { data: b } = await supabase.from('fin_client_billings').select('status, contract_id, period_no').eq('id', id).single();
  if (b?.status !== 'draft') fail(tx('Only a draft progress payment can be edited.'));
  const { data: prevB } = await supabase.from('fin_client_billings').select('id').eq('contract_id', b!.contract_id).eq('period_no', b!.period_no - 1).maybeSingle();
  const prev = prevB ? (await supabase.from('fin_client_billing_lines').select('sov_id, cum_pct').eq('billing_id', prevB.id)).data ?? [] : [];
  const { data: lines } = await supabase.from('fin_client_billing_lines').select('id, sov_id, fin_prime_sov(code)').eq('billing_id', id);
  const typed: { id: string; v: number }[] = [];
  for (const l of (lines ?? []) as any[]) {
    const v = num(f, `p_${l.id}`); if (v === null) continue;
    const p = Number(prev.find((x) => x.sov_id === l.sov_id)?.cum_pct ?? 0);
    if (v < p) fail(tx('{code}: cumulative % cannot go below the previous progress payment ({b}%).', { code: l.fin_prime_sov?.code, b: p }));
    if (v > 100) fail(tx('{code}: cannot exceed 100%.', { code: l.fin_prime_sov?.code }));
    typed.push({ id: l.id, v });
  }
  const { error } = await supabase.from('fin_client_billings').update({ period_end: str(f, 'period_end'), retention_pct: num(f, 'retention_pct') ?? 0, advance_recovery: moneyIn(f, 'advance_recovery') ?? 0, other_deductions: moneyIn(f, 'other_deductions') ?? 0, vat_pct: num(f, 'vat_pct') ?? 20, notes: str(f, 'notes') }).eq('id', id);
  if (error) fail(error.message);
  for (const { id: line, v } of typed) await supabase.from('fin_client_billing_lines').update({ cum_pct: v }).eq('id', line);
  await recalcBilling(supabase, id, f);
  R(`/app/cost/client-payments/${id}`);
}
/** Calculates price escalation (from indices or manual) and withholding tax and writes them to the progress payment (C-16). */
async function recalcBilling(supabase: any, id: string, f?: FormData) {
  const { data: b } = await supabase.from('fin_client_billings').select('*, fin_prime_contracts(*), fin_client_billing_lines(sov_id, cum_pct)').eq('id', id).single();
  const k = b.fin_prime_contracts;
  const { data: prevB } = await supabase.from('fin_client_billings').select('fin_client_billing_lines(sov_id, cum_pct)').eq('contract_id', b.contract_id).eq('period_no', b.period_no - 1).maybeSingle();
  const { data: sov } = await supabase.from('fin_prime_sov').select('id, amount').eq('contract_id', b.contract_id);
  const amt = new Map((sov ?? []).map((x: any) => [x.id, Number(x.amount)]));
  const pp = new Map(((prevB?.fin_client_billing_lines ?? []) as any[]).map((l) => [l.sov_id, Number(l.cum_pct)]));
  const lines = (b.fin_client_billing_lines ?? []).map((l: any) => ({ amount: amt.get(l.sov_id) ?? 0, cum_pct: Number(l.cum_pct), prev_pct: pp.get(l.sov_id) ?? 0 }));
  const patch: any = {};
  if (k.escalation_enabled) {
    const indices: Record<string, number> = { ...(b.escalation_indices ?? {}) };
    if (f) for (const w of escWeights(k)) { const v = num(f, `idx_${w.code}`); if (v !== null) indices[w.code] = v; }
    patch.escalation_indices = indices;
    const manual = f ? f.get('escalation_manual') === 'on' : b.escalation_manual;
    patch.escalation_manual = manual;
    const period = billingCalc(lines, { ...b, escalation_amount: 0 }).periodGross;
    patch.escalation_amount = manual ? (f ? moneyIn(f, 'escalation_amount') ?? 0 : b.escalation_amount) : Math.round(escalationCalc(period, Number(k.escalation_b), escWeights(k), indices).amount * 100) / 100;
  } else patch.escalation_amount = 0;
  const c = billingCalc(lines, { ...b, escalation_amount: patch.escalation_amount }, billingOpts(k));
  patch.withholding_amount = Math.round(c.withholding * 100) / 100;
  patch.vat_withheld_amount = Math.round(c.vatWithheld * 100) / 100;
  await supabase.from('fin_client_billings').update(patch).eq('id', id);
}
export async function setClientBillingStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, to = str(f, 'to')!;
  const { data: b } = await supabase.from('fin_client_billings').select('*, fin_prime_contracts(payment_days)').eq('id', id).single();
  if (!b) fail(tx('No record.'));
  const patch: any = { status: to };
  if (to === 'certified') {
    if (b!.status !== 'submitted') fail(tx('Submit to the client first.'));
    patch.certified_amount = moneyIn(f, 'certified_amount'); patch.certified_by = user.id; patch.certified_at = now();
    const days = Number((b as any).fin_prime_contracts?.payment_days ?? 30);
    const d = new Date(b!.period_end); d.setDate(d.getDate() + days); patch.due_date = str(f, 'due_date') ?? d.toISOString().slice(0, 10);
  }
  if (to === 'paid') { patch.paid_date = str(f, 'paid_date') ?? todayIst(); patch.paid_amount = moneyIn(f, 'paid_amount') ?? b!.certified_amount; }
  if (to === 'draft' && b!.status === 'paid') fail(tx('A collected progress payment cannot be reverted.'));
  const { error } = await supabase.from('fin_client_billings').update(patch).eq('id', id);
  if (error) fail(error.message);
  R(`/app/cost/client-payments/${id}`, '/app/cost/client-payments', '/app/cost/general', '/app/cost/cash-flow');
}

// ───────── Direct cost (DC) ─────────
export async function saveDirectCost(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!, id = str(f, 'id');
  const row = { project_id, cost_date: str(f, 'cost_date') ?? todayIst(), dc_type: str(f, 'dc_type') ?? 'EXPENSE', wps_code: str(f, 'wps_code'), cost_type: str(f, 'cost_type'), vendor_id: str(f, 'vendor_id'), description: str(f, 'description'), amount: moneyIn(f, 'amount') ?? 0, currency: str(f, 'currency') ?? 'TRY' };
  if (!row.wps_code || !row.description || !row.amount) fail(tx('WPS, description and amount are required.'));
  if (row.dc_type === 'PAYROLL' || row.cost_type === 'LAB') fail(tx('Labour (payroll) cost is imported from accounting (C-15); use the "Import from accounting" section.'));
  const { error } = id ? await supabase.from('fin_direct_costs').update(row).eq('id', id).eq('status', 'pending') : await supabase.from('fin_direct_costs').insert({ ...row, number: await nextNo(supabase, project_id, 'DC', 6) });
  if (error) fail(error.message);
  R('/app/cost/direct', '/app/cost');
}
export async function setDirectCostStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const ids = f.getAll('ids').map(String).filter(Boolean); const one = str(f, 'id'); if (one) ids.push(one);
  const to = str(f, 'to')!;
  if (!ids.length) fail(tx('Select records.'));
  const { data: dcs } = await supabase.from('fin_direct_costs').select('id, created_by, number, source').in('id', ids);
  const own = to === 'approved' && (dcs ?? []).find((d) => d.source !== 'equipment' && d.created_by === user.id);
  if (own) await sod(supabase, user.id, own.created_by, 'maliyet.fin_direct_costs.change', tx('direct cost ({number})', { number: own.number }));
  const { error } = await supabase.from('fin_direct_costs').update({ status: to, ...(to === 'approved' ? { approved_by: user.id, approved_at: now() } : {}) }).in('id', ids);
  if (error) fail(error.message);
  R('/app/cost/direct', '/app/cost', '/app/cost/general');
}
/** Imports Equipment's finalised internal hire (eq_charges POSTED) as direct cost; the same record is not imported twice (C-06). */
export async function importEquipmentCharges(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!;
  const { data: ch } = await supabase.from('eq_charges').select('id, period, wps_code, amount, currency, eq_assets(code, name)').eq('project_id', project_id).eq('status', 'POSTED');
  const { data: have } = await supabase.from('fin_direct_costs').select('source_ref').eq('project_id', project_id).eq('source', 'equipment');
  const got = new Set((have ?? []).map((h) => h.source_ref));
  const { data: closed } = await supabase.from('fin_periods').select('period').eq('project_id', project_id).eq('status', 'closed');
  const shut = new Set((closed ?? []).map((c) => c.period));
  let n = 0;
  for (const c of (ch ?? []) as any[]) {
    if (got.has(`eq:${c.id}`) || !Number(c.amount)) continue;
    const date = shut.has(c.period) ? `${thisMonth()}-01` : `${c.period}-28`;
    const { error } = await supabase.from('fin_direct_costs').insert({ project_id, number: await nextNo(supabase, project_id, 'DC', 6), cost_date: date, dc_type: 'EQUIP', wps_code: c.wps_code ?? tx('(no WPS)'), cost_type: 'EQP', description: `${tx('Internal hire')} ${c.period} · ${c.eq_assets?.code ?? ''} ${c.eq_assets?.name ?? ''}`.trim(), amount: c.amount, currency: c.currency, status: 'approved', source: 'equipment', source_ref: `eq:${c.id}`, approved_at: now() });
    if (!error) n++;
  }
  R('/app/cost/direct', '/app/cost');
  redirect(`/app/cost/direct?p=${project_id}&mesaj=${encodeURIComponent(tx('{a} internal hire records imported.', { a: n }))}`);
}

/** Import from accounting (C-15): pasted lines → approved direct cost. Format: date;entry no;WPS;type;description;amount;currency
 *  The same entry number is not imported twice; lines in a closed period are skipped. LAB → payroll, others journal. */
export async function importAccounting(f: FormData) {
  const { supabase, user } = await requireActive();
  const project_id = str(f, 'project_id')!;
  const text = String(f.get('rows') ?? '').trim();
  if (!text) fail(tx('No lines to import.'));
  const batch = `ACC-${todayIst().slice(0, 16).replace(/[-:T]/g, '')}`;
  const { data: wps } = await supabase.from('wps_nodes').select('code');
  const known = new Set((wps ?? []).map((w) => w.code));
  let ok = 0; const bad: string[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const [i, line] of lines.entries()) {
    const c = line.split(/\t|;/).map((x) => x.trim());
    if (i === 0 && /tarih|date/i.test(c[0])) continue;
    const [d0, ref, wps_code, ct, desc, amt, cur] = c;
    const date = /^\d{2}\.\d{2}\.\d{4}$/.test(d0 ?? '') ? d0.split('.').reverse().join('-') : d0;
    const amount = parseMoney(amt);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !ref || !wps_code || !amount) { bad.push(tx('{a}: format', { a: i + 1 })); continue; }
    if (!known.has(wps_code)) { bad.push(tx('{a}: no WPS {wps_code}', { a: i + 1, wps_code })); continue; }
    const type = (ct || 'LAB').toUpperCase();
    const { error } = await supabase.from('fin_direct_costs').insert({ project_id, number: await nextNo(supabase, project_id, 'DC', 6), cost_date: date, dc_type: type === 'LAB' ? 'PAYROLL' : 'JOURNAL', wps_code, cost_type: ['LAB', 'MAT', 'EQP', 'SUB', 'SRV', 'OVH', 'OTH'].includes(type) ? type : 'OTH', description: desc || tx('Accounting entry {ref}', { ref }), amount, currency: (cur || 'TRY').toUpperCase(), status: 'approved', approved_by: user.id, approved_at: now(), source: 'accounting', source_ref: `acc:${project_id}:${ref}`, import_batch: batch });
    if (error) bad.push(`${i + 1}: ${error.code === '23505' ? tx('entry {ref} already imported', { ref }) : /Period .*closed/.test(error.message) ? tx('closed period') : error.message}`); else ok++;
  }
  R('/app/cost/direct', '/app/cost', '/app/cost/general');
  redirect(`/app/cost/direct?p=${project_id}&mesaj=${encodeURIComponent(tx('{ok} lines imported ({batch}).{c}', { ok, batch, c: bad.length ? tx(' Skipped {length}: {b}', { length: bad.length, b: bad.slice(0, 6).join(' · ') }) : '' }))}`);
}

// ───────── Forecast ─────────
export async function saveForecastRow(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!, wps_code = str(f, 'wps_code')!;
  const method = str(f, 'method') ?? 'auto';
  if (['manual_etc', 'manual_eac'].includes(method) && moneyIn(f, 'manual_value') === null) fail(tx('Enter an amount for the manual method.'));
  if (['manual_etc', 'manual_eac', 'performance'].includes(method) && !str(f, 'note')) fail(tx('Enter a reason for the manual / performance method (C-07).'));
  if (method === 'performance' && !(Number(num(f, 'pct_complete')) > 0)) fail(tx('Enter physical completion % for the performance method.'));
  const sm = str(f, 'start_month'), em = str(f, 'end_month');
  if (sm && em && em < sm) fail(tx('The end month cannot be before the start.'));
  const spread: Record<string, number> = {};
  for (const [k, v] of Array.from(f.entries())) if (k.startsWith('m_') && String(v).trim()) spread[k.slice(2)] = readNumber(String(v)) ?? 0;
  const { error } = await supabase.from('fin_forecast').upsert({ project_id, wps_code, method, pct_complete: num(f, 'pct_complete'), manual_value: moneyIn(f, 'manual_value'), curve: str(f, 'curve') ?? 'linear', start_month: sm, end_month: em, spread, note: str(f, 'note'), updated_at: now() }, { onConflict: 'project_id,wps_code' });
  if (error) fail(error.message);
  R('/app/cost/forecast', '/app/cost', '/app/cost/general');
}
export async function saveForecastSnapshot(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!, period = str(f, 'period') ?? thisMonth();
  const { data: per } = await supabase.from('fin_periods').select('status').eq('project_id', project_id).eq('period', period).maybeSingle();
  if (per?.status === 'closed') fail(tx('Period {period} is closed; the snapshot cannot be changed.', { period }));
  const d = await loadCost(supabase, project_id);
  const rows = rollup(d); const T = totals(rows); const rev = await loadRevenue(supabase, project_id);
  const data = Object.keys(d.leaf).map((k) => { const r = rows.find((x) => x.code === k); return r ? { code: k, rb: r.rb, pb: r.pb, pc: r.pc, act: r.act, ftc: r.ftc, eac: r.eac } : null; }).filter(Boolean);
  const { error } = await supabase.from('fin_forecast_snapshots').upsert({ project_id, period, revised_budget: T.rb, projected_budget: T.pb, committed: T.com, actual: T.act, eac: T.eac, revenue: rev.revised, data, note: str(f, 'note') }, { onConflict: 'project_id,period' });
  if (error) fail(error.message);
  R('/app/cost/forecast', '/app/cost/general');
}

// ───────── CVR and period close ─────────
export async function addCvrAdjustment(f: FormData) {
  const { supabase } = await requireActive();
  const kind = str(f, 'kind')!;
  if (!ADJ_TR[kind]) fail(tx('Invalid adjustment type.'));
  const row = { project_id: str(f, 'project_id'), period: str(f, 'period'), kind, wps_code: str(f, 'wps_code'), amount: moneyIn(f, 'amount') ?? 0, reason: str(f, 'reason') };
  if (!row.amount || !row.reason) fail(tx('Amount and reason are required.'));
  const { error } = await supabase.from('fin_cvr_adjustments').insert(row);
  if (error) fail(error.message);
  R('/app/cost/cvr');
}
export async function deleteCvrAdjustment(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('fin_cvr_adjustments').delete().eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  R('/app/cost/cvr');
}
/** Calculates the CVR, freezes it and closes the period (C-12). The preparer (first to say "prepare") cannot close. */
export async function cvrAction(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const project_id = str(f, 'project_id')!, period = str(f, 'period')!, act = str(f, 'act')!;
  const { data: per } = await supabase.from('fin_periods').select('*').eq('project_id', project_id).eq('period', period).maybeSingle();
  if (act === 'reopen') {
    if (profile.role !== 'admin') fail(tx('Only an admin reopens a closed period.'));
    await supabase.from('fin_periods').update({ status: 'open', closed_at: null, closed_by: null }).eq('project_id', project_id).eq('period', period);
    R('/app/cost/cvr'); return;
  }
  if (per?.status === 'closed') fail(tx('The period is already closed.'));
  if (act === 'prepare') {
    const { error } = await supabase.from('fin_periods').upsert({ project_id, period, status: 'open', prepared_by: user.id, note: str(f, 'note') });
    if (error) fail(error.message);
    R('/app/cost/cvr'); return;
  }
  // close
  if (!per?.prepared_by) fail(tx('First mark the CVR as "Prepared".'));
  await sod(supabase, user.id, per!.prepared_by, 'maliyet.fin_budget_changes.change', tx('the CVR'));
  const d = await loadCost(supabase, project_id); const rows = rollup(d); const T = totals(rows); const rev = await loadRevenue(supabase, project_id); const w = wip(T, rev);
  const { data: adj } = await supabase.from('fin_cvr_adjustments').select('kind, amount').eq('project_id', project_id).eq('period', period);
  let costAdj = 0, valueAdj = 0;
  for (const a of adj ?? []) { const [, sign, side] = ADJ_TR[a.kind]; if (side === 'cost') costAdj += sign * Number(a.amount); else valueAdj += sign * Number(a.amount); }
  const cvr = { at: now(), cur: 'TRY', cost: T.act, costAdj, adjCost: T.act + costAdj, value: rev.billed, valueAdj, adjValue: rev.billed + valueAdj, margin: rev.billed + valueAdj - (T.act + costAdj), revised_budget: T.rb, eac: T.eac, revenue: rev.revised, forecastMargin: w.margin, earned: w.earned, overUnder: w.overUnder, pct: w.pct };
  const { error } = await supabase.from('fin_periods').update({ status: 'closed', cvr, closed_by: user.id, closed_at: now() }).eq('project_id', project_id).eq('period', period);
  if (error) fail(error.message);
  // the forecast snapshot is also taken when the period closes
  const data = rows.filter((r) => d.leaf[r.code]).map((r) => ({ code: r.code, rb: r.rb, pb: r.pb, pc: r.pc, act: r.act, ftc: r.ftc, eac: r.eac }));
  await supabase.from('fin_forecast_snapshots').upsert({ project_id, period, revised_budget: T.rb, projected_budget: T.pb, committed: T.com, actual: T.act, eac: T.eac, revenue: rev.revised, data, note: 'Dönem kapanışı' }, { onConflict: 'project_id,period' });
  R('/app/cost/cvr', '/app/cost/general', '/app/cost/forecast');
}
