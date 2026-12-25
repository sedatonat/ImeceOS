'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail } from '@/lib/fail';
import { between, str, num } from '@/lib/form';
import { tx } from '@/lib/tx';

const back = (id: string) => revalidatePath(`/app/rfq/${id}`);
const w = (f: FormData, k: string) => { const v = num(f, k); return v == null ? null : v; };

/** RFQ evaluation settings (weights, financing rate, minimum technical score, currency). The database checks procurement.bid_eval.change. */
export async function saveBidEvalSettings(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const row = {
    rfq_id, currency: (str(f, 'currency') ?? 'TRY').toUpperCase(),
    technical_weight: w(f, 'technical_weight') ?? 40, commercial_weight: w(f, 'commercial_weight') ?? 60,
    financing_rate_pct: w(f, 'financing_rate_pct') ?? 0, min_tech_score: w(f, 'min_tech_score') ?? 60,
    coi_required: f.get('coi_required') === 'on',
  };
  if (row.technical_weight + row.commercial_weight <= 0) fail(tx('The weights cannot both be zero.'));
  const { error } = await supabase.from('rfq_bid_eval').upsert(row, { onConflict: 'rfq_id' });
  if (error) fail(error.message);
  await audit(supabase, user, 'rfq_bid_eval_settings', rfq_id, row);
  back(rfq_id);
}

/** Technical score and TCO cost elements of one bidder. */
export async function saveBidEvalVendor(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!, vendor_id = str(f, 'vendor_id')!;
  const score = w(f, 'tech_score');
  if (score != null && (score < 0 || score > 100)) fail(tx('Technical score must be between 0 and 100.'));
  const row = {
    rfq_id, vendor_id, tech_score: score, fx_rate: w(f, 'fx_rate') || null,
    freight: w(f, 'freight') ?? 0, duty: w(f, 'duty') ?? 0, installation: w(f, 'installation') ?? 0,
    warranty_credit: w(f, 'warranty_credit') ?? 0,
    advance_pct: w(f, 'advance_pct') ?? 0, advance_months: w(f, 'advance_months'), notes: str(f, 'notes'),
    // other_adjust is the sum of the itemised adjustments (0096); a saved rate counts as checked today.
    ...(w(f, 'fx_rate') ? { fx_refreshed_at: new Date().toISOString() } : {}),
  };
  const { error } = await supabase.from('rfq_bid_eval_vendors').upsert(row, { onConflict: 'rfq_id,vendor_id' });
  if (error) fail(error.message);
  await audit(supabase, user, 'rfq_bid_eval_vendor', rfq_id, { vendor_id });
  back(rfq_id);
}

/** Company default weights (company policy). The database checks procurement.bid_eval.policy. */
export async function saveBidEvalPolicy(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id');
  const row = {
    technical_weight: w(f, 'technical_weight') ?? 40, commercial_weight: w(f, 'commercial_weight') ?? 60,
    financing_rate_pct: w(f, 'financing_rate_pct') ?? 0, min_tech_score: w(f, 'min_tech_score') ?? 60,
    coi_required: f.get('coi_required') === 'on',
  };
  if (row.technical_weight + row.commercial_weight <= 0) fail(tx('The weights cannot both be zero.'));
  const { data: cur } = await supabase.from('bid_eval_policy').select('id').maybeSingle();
  const { data: done, error } = cur ? await supabase.from('bid_eval_policy').update(row).eq('id', cur.id).select('id') : await supabase.from('bid_eval_policy').insert(row).select('id');
  if (error) fail(error.message);
  if (!done?.length) fail(tx('You do not have the right to change the company default.'));
  await audit(supabase, user, 'bid_eval_policy', 'company', row);
  if (rfq_id) back(rfq_id);
}

/** Quote-threshold policy (W3-04): company row, or a project row that overrides it. The database checks procurement.quote_policy.change. */
export async function saveQuotePolicy(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id');
  const project_id = str(f, 'project_id');
  const threshold = w(f, 'threshold_amount');
  if (threshold == null || threshold < 0) fail(tx('Enter a threshold amount (0 or more).'));
  const row = {
    project_id, currency: (str(f, 'currency') ?? 'TRY').toUpperCase(), threshold_amount: threshold,
    min_quotes: between(f, 'min_quotes', tx('Minimum number of quotes'), 1) ?? 3, split_window_days: between(f, 'split_window_days', tx('Split check window (days)'), 1, 366) ?? 30,
    exempt_bidding_types: f.getAll('exempt_bidding_types').map(String).filter(Boolean),
    public_law: f.get('public_law') === 'on', active: f.get('active') === 'on',
  };
  let q = supabase.from('proc_quote_policy').select('id');
  q = project_id ? q.eq('project_id', project_id) : q.is('project_id', null);
  const { data: cur } = await q.maybeSingle();
  const { data: done, error } = cur ? await supabase.from('proc_quote_policy').update(row).eq('id', cur.id).select('id') : await supabase.from('proc_quote_policy').insert(row).select('id');
  if (error) fail(error.message);
  if (!done?.length) fail(tx('You do not have the right to change the quote rule.'));
  await audit(supabase, user, 'proc_quote_policy', project_id ?? 'company', row);
  if (rfq_id) back(rfq_id);
}
