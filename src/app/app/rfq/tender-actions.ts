'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { moneyIn, num, str } from '@/lib/form';
import { mailAll } from '@/lib/supplier-mail';
import { tx } from '@/lib/tx';

// Wave 4 · tender process (0096). The rules live in the database; these actions only call it.
const path = (id: string, tab?: string) => `/app/rfq/${id}${tab ? '?sekme=' + tab : ''}`;

/** M118: open a new quote round (right procurement.rfq.new_round, checked in the database). */
export async function openRound(f: FormData) {
  const { supabase } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const { error } = await supabase.rpc('rfq_open_round', { p_rfq: rfq_id, p_reason: str(f, 'reason'), p_due: str(f, 'due'), p_note: str(f, 'note'), p_reuse: f.get('reuse') === 'on' });
  if (error) fail(error.message);
  const told = await mailAll(supabase, rfq_id, 'round', { text: str(f, 'note') });
  revalidatePath(path(rfq_id, 'teklif'));
  if (told) ok(told);
}

/** M118: the exchange rate of a vendor's old quote was checked (clears the 14-day warning). */
export async function confirmFx(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!, vendor_id = str(f, 'vendor_id')!;
  const { error } = await supabase.from('rfq_bid_eval_vendors').upsert({ rfq_id, vendor_id, fx_refreshed_at: new Date().toISOString() }, { onConflict: 'rfq_id,vendor_id' });
  if (error) fail(error.message);
  await audit(supabase, user, 'rfq_fx_checked', rfq_id, { vendor_id });
  revalidatePath(path(rfq_id, 'teklif'));
}

/** M119: reason a bidder did not quote, and the follow-up mark. */
export async function saveNoBid(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!, vendor_id = str(f, 'vendor_id')!;
  const reason = str(f, 'no_bid_reason');
  const patch: any = { no_bid_reason: reason, no_bid_note: str(f, 'no_bid_note') };
  if (f.get('called') === 'on') { patch.followed_up_at = new Date().toISOString(); patch.followed_up_by = user.id; }
  const { error } = await supabase.from('rfq_vendors').update(patch).eq('rfq_id', rfq_id).eq('vendor_id', vendor_id);
  if (error) fail(error.message);
  await audit(supabase, user, 'rfq_no_bid', rfq_id, { vendor_id, reason });
  revalidatePath(path(rfq_id, 'teklifci'));
}

/** M119: open "call this vendor" tasks for invited vendors that have not quoted (closing within 2 days). */
export async function createFollowups(f: FormData) {
  const { supabase } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const days = Math.max(0, Math.round(num(f, 'days') ?? 2)), { data: n, error } = await supabase.rpc('rfq_create_followups', { p_rfq: rfq_id, p_days: days });
  if (error) fail(error.message);
  revalidatePath(path(rfq_id, 'teklifci'));
  if (!n) fail(tx('No call task was opened. A task is opened once for each firm without a quote, when the last day is at most {n} days away.', { n: days }));
  ok(tx('{n} call tasks opened in Task Management.', { n: Number(n) }));
}

/** M11: answer a question; the answer is shared with all bidders without naming the asker or the author. */
export async function answerQuestion(f: FormData) {
  const { supabase } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!, parent_id = str(f, 'parent_id')!;
  const body = str(f, 'body');
  if (!body) fail(tx('Write the answer.'));
  const { error } = await supabase.from('rfq_messages').insert({ rfq_id, parent_id, kind: 'answer', body, visibility: 'all' });
  if (error) fail(error.message);
  const told = await mailAll(supabase, rfq_id, 'notice', { about: 'answer' });
  revalidatePath(path(rfq_id, 'iletisim'));
  if (told) ok(told);
}

export async function issueAddendum(f: FormData) {
  const { supabase } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const { error } = await supabase.rpc('rfq_issue_addendum', { p_rfq: rfq_id, p_title: str(f, 'title') ?? '', p_body: str(f, 'body') ?? '', p_new_due: str(f, 'new_due') });
  if (error) fail(error.message);
  const told = await mailAll(supabase, rfq_id, 'notice', { about: 'addendum', text: `${str(f, 'title')}\n${str(f, 'body')}` });
  revalidatePath(path(rfq_id));
  revalidatePath(path(rfq_id, 'iletisim'));
  if (told) ok(told);
}

/** Record acknowledgements. vendor_id empty = every vendor still pending for this addendum. */
export async function ackAddendum(f: FormData) {
  const { supabase } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const { error } = await supabase.rpc('rfq_ack_addendum', { p_addendum: str(f, 'addendum_id'), p_vendor: str(f, 'vendor_id'), p_note: str(f, 'note') });
  if (error) fail(error.message);
  revalidatePath(path(rfq_id, 'iletisim'));
}

/** Company tender policy flags (all default off). The database checks procurement.tender_policy.change. */
export async function saveTenderPolicy(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id');
  const row = { addendum_ack_required: f.get('addendum_ack_required') === 'on', open_questions_block_award: f.get('open_questions_block_award') === 'on', min_bid_days_on: f.get('min_bid_days_on') === 'on' };
  const { data: cur } = await supabase.from('tender_policy').select('id').maybeSingle();
  const { data: done, error } = cur ? await supabase.from('tender_policy').update(row).eq('id', cur.id).select('id') : await supabase.from('tender_policy').insert(row).select('id');
  if (error) fail(error.message);
  if (!done?.length) fail(tx('You do not have the right to change the tender rules.'));
  await audit(supabase, user, 'tender_policy', 'company', row);
  if (rfq_id) revalidatePath(path(rfq_id));
}

export async function addMinDays(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id');
  const days = Math.round(num(f, 'days') ?? 0);
  if (days < 1 || days > 365) fail(tx('Enter the minimum number of days (1 to 365).'));
  if ((moneyIn(f, 'budget_from') ?? 0) < 0) fail(tx('The budget cannot be below zero.'));
  const row = { rfq_type: str(f, 'rfq_type'), budget_from: moneyIn(f, 'budget_from') ?? 0, days };
  const { error } = await supabase.from('tender_min_days').insert(row);
  if (error) fail(error.message);
  await audit(supabase, user, 'tender_min_days', 'company', row);
  if (rfq_id) revalidatePath(path(rfq_id));
}

export async function removeMinDays(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id');
  const { error } = await supabase.from('tender_min_days').delete().eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  await audit(supabase, user, 'tender_min_days_remove', str(f, 'id')!);
  if (rfq_id) revalidatePath(path(rfq_id));
}

/** M15: one itemised adjustment of a bid (amount in the bidder's quote currency, + cost / − credit, with its basis). */
export async function addAdjustment(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!, vendor_id = str(f, 'vendor_id')!;
  const amount = moneyIn(f, 'amount');
  if (amount == null || amount === 0) fail(tx('Enter the adjustment amount (+ cost / − credit).'));
  if ((str(f, 'basis_text') ?? '').length < 5) fail(tx('Write the basis of the adjustment (at least 5 characters).'));
  const { error } = await supabase.from('rfq_bid_adjustments').insert({ rfq_id, vendor_id, kind: str(f, 'kind') ?? 'other', amount, basis_text: str(f, 'basis_text') });
  if (error) fail(error.message);
  await audit(supabase, user, 'rfq_bid_adjustment', rfq_id, { vendor_id, amount });
  revalidatePath(path(rfq_id, 'tablo'));
}

export async function removeAdjustment(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const { error } = await supabase.from('rfq_bid_adjustments').delete().eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  await audit(supabase, user, 'rfq_bid_adjustment_remove', rfq_id, { id: str(f, 'id') });
  revalidatePath(path(rfq_id, 'tablo'));
}
