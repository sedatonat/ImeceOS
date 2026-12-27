'use server';
import { revalidatePath } from 'next/cache';
import { getURLFromRedirectError } from 'next/dist/client/components/redirect';
import { isRedirectError } from 'next/dist/client/components/redirect-error';
import { requireActive } from '@/lib/session';
import { fail, humanError, ok } from '@/lib/fail';
import { str } from '@/lib/form';
import { loadCatalog } from '@/lib/tasks-server';
import { tx } from '@/lib/tx';
import { leavesApproved } from '../hr/notices';
import { approveExpenseToday, approveLeaveToday } from '../hr/today-actions';
import { decidePo } from '../orders/actions';
import { decideOverage } from '../orders/overage-actions';
import { decide as decideMr } from '../requisitions/actions';
import { boardMove } from '../tasks/actions';
import { decideReceipt } from '../warehouse/actions';

export async function remind(kind: string, id: string): Promise<{ told?: number; error?: string }> {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.rpc('approval_remind', { p_kind: String(kind), p_id: String(id) });
  if (error) return { error: humanError(error) };
  revalidatePath('/app/approvals');
  return { told: Number(data ?? 0) };
}

/** A card moves on by the step of its workflow that gives or refuses the approval. */
async function decideCard(f: FormData) {
  const { supabase } = await requireActive();
  const [cat, { data: card }] = await Promise.all([loadCatalog(supabase), supabase.from('tm_items').select('key, type_code, status').eq('id', str(f, 'id')!).maybeSingle()]);
  const post = str(f, 'decision') === 'approved' ? 'approve_step' : 'reject_step';
  const move = card && cat.transitions.find((t) => t.workflow_code === cat.T[card.type_code]?.workflow_code && t.from_status === card.status && t.post.includes(post));
  if (!move) fail(tx('This card is no longer in approval.'));
  const r = await boardMove(card.key, move.id, str(f, 'remarks'));
  if (r.err) fail(r.err);
}

// Each kind of record keeps its own action with its own checks: [action, name of its field, its word for a refusal].
const DECIDE: Record<string, [(f: FormData) => Promise<unknown>, string, string]> = {
  po: [decidePo, 'po_id', 'declined'], mr: [decideMr, 'mr_id', 'declined'], receipt: [decideReceipt, 'id', 'declined'], overage: [decideOverage, 'step_id', 'rejected'],
  leave: [approveLeaveToday, 'id', 'rejected'], expense: [approveExpenseToday, 'id', 'rejected'], task: [decideCard, 'id', 'rejected'],
};

/** Decide on the approvals page and go on with the next record. A refusal of the action itself comes back to the same record. */
export async function decideHere(f: FormData) {
  await requireActive();
  const [run, field, no] = DECIDE[str(f, 'kind') ?? ''] ?? fail(tx('The operation could not be completed.'));
  const decision = str(f, 'decision'), g = new FormData();
  if (decision !== 'approved' && !str(f, 'remarks')) fail(tx('A reason is required to reject or put on hold.'));
  g.set(field, str(f, 'id') ?? '');
  g.set('decision', decision === 'approved' ? 'approved' : decision === 'suspended' ? 'suspended' : no);
  if (str(f, 'remarks')) g.set('remarks', str(f, 'remarks')!);
  try { await run(g); } catch (e) {
    // The action says "done" by leading back with a message; only "refused" stops here.
    if (!isRedirectError(e) || /[?&]hata=/.test(getURLFromRedirectError(e) ?? '')) throw e;
  }
  revalidatePath('/app', 'layout');
  const next = str(f, 'next'), n = str(f, 'name') ?? '';
  ok(decision === 'approved' ? tx('Approved: {n}', { n }) : decision === 'suspended' ? tx('Put on hold: {n}', { n }) : tx('Rejected: {n}', { n }), next?.startsWith('/app/approvals') ? next : '/app/approvals?v=mine');
}

/** Many leaves at once. The rules of the database hold for each of them; one that is refused does not stop the others. */
export async function approveLeaves(f: FormData) {
  const { supabase, user } = await requireActive();
  const ids = Array.from(new Set(f.getAll('leave').map(String))).slice(0, 500);
  if (!ids.length) fail(tx('Tick the leaves first.'));
  const set = { status: 'approved', decided_by: user.id, decided_at: new Date().toISOString() }, cols = 'id, status, start_date, end_date, employee_id';
  const done: { id: string; status: string; start_date: string; end_date: string; employee_id: string }[] = [];
  let why = '';
  for (let i = 0; i < ids.length; i += 80) {
    const part = ids.slice(i, i + 80), r = await supabase.from('hr_leaves').update(set).in('id', part).eq('status', 'pending').select(cols);
    if (!r.error) { done.push(...(r.data ?? [])); continue; }
    for (const id of part) { const x = await supabase.from('hr_leaves').update(set).eq('id', id).eq('status', 'pending').select(cols); if (x.error) why = humanError(x.error); else done.push(...(x.data ?? [])); }
  }
  if (!done.length) fail(why || tx('You do not have permission for this (you cannot decide on your own leave).'));
  const who = new Map<string, string | null>(), people = Array.from(new Set(done.map((x) => x.employee_id)));
  for (let i = 0; i < people.length; i += 80) for (const e of (await supabase.from('hr_employees').select('id, user_id').in('id', people.slice(i, i + 80))).data ?? []) who.set(e.id, e.user_id);
  await leavesApproved(supabase, user.id, done.map((x) => ({ ...x, user_id: who.get(x.employee_id) ?? null })));
  revalidatePath('/app', 'layout');
  const left = ids.length - done.length;
  ok(tx('{n} leaves were approved.', { n: done.length }) + (left ? ` ${tx('{n} were not: {why}', { n: left, why: why || tx('they were decided in the meantime.') })}` : ''), '/app/approvals?v=mine&k=leave');
}
