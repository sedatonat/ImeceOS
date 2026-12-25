'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { bool, moneyIn, num, str } from '@/lib/form';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

// Contract stages, terms, payment triggers and receipt acceptance (0097). The database checks every right and rule.

const back = (po: string | null) => revalidatePath(po ? `/app/orders/${po}` : '/app/orders');

export async function toggleContractStep(f: FormData) {
  const { supabase, user } = await requireActive();
  const po_id = str(f, 'po_id')!; const step_code = str(f, 'step_code')!;
  if (f.get('done') === '1') {
    const { error } = await supabase.from('po_contract_steps').delete().eq('po_id', po_id).eq('step_code', step_code);
    if (error) fail(error);
    await audit(supabase, user, 'po_contract_step_undo', po_id, { step_code });
  } else {
    const { error } = await supabase.from('po_contract_steps').upsert({ po_id, step_code, note: str(f, 'note') }, { onConflict: 'po_id,step_code' });
    if (error) fail(error);
    await audit(supabase, user, 'po_contract_step_done', po_id, { step_code });
  }
  back(po_id);
  ok(tx('Contract step saved.'));
}

export async function savePoTerms(f: FormData) {
  const { supabase, user } = await requireActive();
  const po_id = str(f, 'po_id')!;
  const row = {
    po_id, ld_pct_per_week: num(f, 'ld_pct_per_week'), ld_cap_pct: num(f, 'ld_cap_pct'), warranty_months: num(f, 'warranty_months'),
    warranty_start: str(f, 'warranty_start'), acceptance_criteria: str(f, 'acceptance_criteria'), price_adjustment: str(f, 'price_adjustment') ?? 'fixed',
    force_majeure: bool(f, 'force_majeure'), return_freight_by: str(f, 'return_freight_by'), governing_law: str(f, 'governing_law'),
    arbitration: str(f, 'arbitration'), signed_by_authorised: bool(f, 'signed_by_authorised'),
  };
  const { error } = await supabase.from('po_terms').upsert(row, { onConflict: 'po_id' });
  if (error) fail(error);
  await audit(supabase, user, 'po_terms_save', po_id);
  back(po_id);
  ok(tx('Contract terms saved.'));
}

export async function saveClauseChecks(f: FormData) {
  const { supabase, user } = await requireActive();
  const po_id = str(f, 'po_id')!;
  const rows: { po_id: string; clause_code: string; status: string }[] = [];
  const clear: string[] = [];
  for (const code of f.getAll('clause').map(String)) {
    const v = str(f, `clause_${code}`);
    if (v === 'ok' || v === 'na') rows.push({ po_id, clause_code: code, status: v }); else clear.push(code);
  }
  if (rows.length) { const { error } = await supabase.from('po_clause_checks').upsert(rows, { onConflict: 'po_id,clause_code' }); if (error) fail(error); }
  if (clear.length) { const { error } = await supabase.from('po_clause_checks').delete().eq('po_id', po_id).in('clause_code', clear); if (error) fail(error); }
  await audit(supabase, user, 'po_clause_checks_save', po_id, { checked: rows.length });
  back(po_id);
  ok(tx('Clause checklist saved.'));
}

/** Change the trigger of a payment plan line (date / milestone / delivery / acceptance). */
export async function savePlanTrigger(f: FormData) {
  const { supabase } = await requireActive();
  const po_id = str(f, 'po_id')!; const id = str(f, 'id')!;
  const trigger_type = str(f, 'trigger_type') ?? 'date';
  const { error } = await supabase.from('po_payment_plan').update({ trigger_type, milestone_id: trigger_type === 'milestone' ? str(f, 'milestone_id') : null, pct: num(f, 'pct') }).eq('id', id);
  if (error) fail(error);
  back(po_id);
  ok(tx('Payment trigger saved.'));
}

/** Move a payment line: due → claimed → paid (the database checks the condition). */
export async function setPlanStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const po_id = str(f, 'po_id')!; const id = str(f, 'id')!; const status = str(f, 'status')!;
  const { error } = await supabase.from('po_payment_plan').update({ status }).eq('id', id);
  if (error) fail(error);
  await audit(supabase, user, `po_plan_${status}`, id, { po_id });
  back(po_id);
  ok(tx('Payment line updated.'));
}

export async function recordPlanAcceptance(f: FormData) {
  const { supabase, user } = await requireActive();
  const po_id = str(f, 'po_id')!; const id = str(f, 'id')!;
  const clear = f.get('clear') === '1';
  const { error } = await supabase.from('po_payment_plan').update({ accepted_at: clear ? null : (str(f, 'accepted_at') ?? todayIst()) }).eq('id', id);
  if (error) fail(error);
  await audit(supabase, user, clear ? 'po_plan_acceptance_clear' : 'po_plan_acceptance', id, { po_id });
  back(po_id);
  ok(clear ? tx('Acceptance removed.') : tx('Acceptance recorded.'));
}

/** Delivery-triggered lines become due once everything has arrived. */
export async function refreshPlan(f: FormData) {
  const { supabase } = await requireActive();
  const po_id = str(f, 'po_id')!;
  const { data, error } = await supabase.rpc('po_plan_refresh', { p_po: po_id });
  if (error) fail(error);
  back(po_id);
  ok(Number(data) > 0 ? tx('{n} payment lines are now due.', { n: Number(data) }) : tx('No payment line became due.'));
}

// ───────── Company rules (contract-policy screen) ─────────
export async function saveContractPolicy(f: FormData) {
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const { data: cur } = await supabase.from('po_contract_policy').select('id, stages_enabled').maybeSingle();
  const stages = bool(f, 'stages_enabled');
  const row: Record<string, unknown> = {
    org_id: org, stages_enabled: stages, terms_enabled: bool(f, 'terms_enabled'), gate_threshold: moneyIn(f, 'gate_threshold') ?? 0,
    currency: (str(f, 'currency') ?? 'TRY').toUpperCase(), unsigned_days: num(f, 'unsigned_days') ?? 30,
  };
  // The unsigned-order alert only looks at orders approved from the day the rule is first switched on.
  if (!cur || (!cur.stages_enabled && stages)) row.stages_from = todayIst();
  const { error } = cur ? await supabase.from('po_contract_policy').update(row).eq('id', cur.id) : await supabase.from('po_contract_policy').insert(row);
  if (error) fail(error);
  await audit(supabase, user, 'po_contract_policy', 'policy', { stages, terms: bool(f, 'terms_enabled') });
  revalidatePath('/app/orders/contract-policy');
  ok(tx('Contract rules saved.'));
}

export async function saveStepTemplate(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const row = {
    name_en: str(f, 'name_en'), name_tr: str(f, 'name_tr') ?? str(f, 'name_en'), owner_role: str(f, 'owner_role') ?? 'procurement',
    sort: num(f, 'sort') ?? 100, required: bool(f, 'required'), before_approval: bool(f, 'before_approval'), active: bool(f, 'active'),
  };
  if (!row.name_en) fail(tx('Write the step name.'));
  const { error } = id ? await supabase.from('contract_step_templates').update(row).eq('id', id)
    : await supabase.from('contract_step_templates').insert({ ...row, code: (str(f, 'code') ?? row.name_en!).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) });
  if (error) fail(error);
  revalidatePath('/app/orders/contract-policy');
  ok(tx('Step saved.'));
}

export async function saveClauseTemplate(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const row = {
    title_en: str(f, 'title_en'), title_tr: str(f, 'title_tr') ?? str(f, 'title_en'), required: bool(f, 'required'),
    min_amount: moneyIn(f, 'min_amount') ?? 0, sort: num(f, 'sort') ?? 100, active: bool(f, 'active'),
  };
  if (!row.title_en) fail(tx('Write the clause title.'));
  const { error } = id ? await supabase.from('contract_clause_library').update(row).eq('id', id)
    : await supabase.from('contract_clause_library').insert({ ...row, code: (str(f, 'code') ?? row.title_en!).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) });
  if (error) fail(error);
  revalidatePath('/app/orders/contract-policy');
  ok(tx('Clause saved.'));
}

/** Mark a category as critical for the requisition quality gate (company-wide: category codes are shared). */
export async function setCategoryCritical(f: FormData) {
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const { data: can } = await supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.contract_policy.change' });
  if (!can) fail(tx('You do not have the right to change contract rules.'));
  const code = str(f, 'code')!;
  const on = f.get('on') === '1';
  const { error } = await supabase.from('category_codes').update({ critical_spec: on }).eq('code', code);
  if (error) fail(error);
  await audit(supabase, user, 'category_critical', code, { on });
  revalidatePath('/app/orders/contract-policy');
  ok(on ? tx('Category marked as critical.') : tx('Category is no longer critical.'));
}
