import { tx } from '@/lib/tx';
import type { SupabaseClient } from '@supabase/supabase-js';
import { notify } from '@/lib/notify';
import { fmtDate } from '@/lib/format';
import { LEAVE_KIND } from '@/lib/leave';

// HR and expense notifications: recipients are found with the user's session (authorization rules), notify() writes the record.
// A notification never breaks the main operation.
async function safe(run: () => Promise<unknown>) { try { await run(); } catch { /* a notification does not stop the operation */ } }

async function holders(s: SupabaseClient, key: string) {
  const { data } = await s.rpc('core_holders_of', { p_key: key });
  return ((data ?? []) as { user_id: string }[]).map((x) => x.user_id);
}

/** New leave request → those who can approve leave (excluding the requester). */
export async function leaveAsked(s: SupabaseClient, actorId: string, leave: { id: string; kind: string; start_date: string; end_date: string; days: number }, who: string, ownerUserId?: string | null) {
  await safe(async () => {
    const ids = (await holders(s, 'hr.leaves.decide')).filter((u) => u !== ownerUserId);
    await notify(s, { event: 'approval', userIds: ids, actorId, link: '/app/hr?durum=pending', title: tx('Leave request awaiting your approval · {who}', { who }),
      body: `${LEAVE_KIND[leave.kind] ?? leave.kind} · ${fmtDate(leave.start_date)} – ${fmtDate(leave.end_date)} · ${tx('{n} working days', { n: leave.days })}`, dedupe: (u) => `leave-ask:${leave.id}:${u}` });
  });
}

/** Leave result → the person who requested the leave. */
export async function leaveDecided(s: SupabaseClient, actorId: string, leave: { id: string; status: string; start_date: string; end_date: string; decision_note?: string | null }, userId?: string | null) {
  if (!userId) return;
  await safe(() => notify(s, { event: 'closed', userIds: [userId], actorId, link: '/app/hr', title: leave.status === 'approved' ? tx('Your leave request was approved') : tx('Your leave request was rejected'),
    body: [`${fmtDate(leave.start_date)} – ${fmtDate(leave.end_date)}`, leave.decision_note].filter(Boolean).join(' · '), dedupe: (u) => `leave-done:${leave.id}:${u}` }));
}
/** Many leaves approved at once → one notice for each person, with the days. */
export async function leavesApproved(s: SupabaseClient, actorId: string, list: { id: string; start_date: string; end_date: string; user_id: string | null }[]) {
  const of = new Map<string, typeof list>();
  for (const l of list) if (l.user_id) of.set(l.user_id, [...(of.get(l.user_id) ?? []), l]);
  const ids = Array.from(of.keys());
  for (let i = 0; i < ids.length; i += 80) {
    await safe(() => notify(s, { event: 'closed', userIds: ids.slice(i, i + 80), actorId, link: '/app/hr', title: tx('Your leave request was approved'),
      body: (u) => of.get(u)!.map((l) => `${fmtDate(l.start_date)} – ${fmtDate(l.end_date)}`).join(', '), dedupe: (u) => `leave-done:${of.get(u)![0].id}:${u}` }));
  }
}

/** New expense → those who can approve the expense (excluding the requester). */
export async function expenseAsked(s: SupabaseClient, actorId: string, claim: { id: string; description: string; amount: number; currency: string }, who: string) {
  await safe(async () => {
    const ids = (await holders(s, 'maliyet.expenses.decide')).filter((u) => u !== actorId);
    await notify(s, { event: 'approval', userIds: ids, actorId, link: '/app/cost/expenses', title: tx('Expense awaiting your approval · {who}', { who }),
      body: `${claim.description} · ${claim.amount} ${claim.currency}`, dedupe: (u) => `exp-ask:${claim.id}:${u}` });
  });
}

/** Expense result → the person who requested the expense. */
export async function expenseDecided(s: SupabaseClient, actorId: string, claim: { id: string; status: string; description: string; amount: number; currency: string; requested_by: string; decision_note?: string | null }) {
  await safe(() => notify(s, { event: 'closed', userIds: [claim.requested_by], actorId, link: '/app/cost/expenses', title: claim.status === 'approved' ? tx('Your expense claim was approved') : tx('Your expense claim was rejected'),
    body: [`${claim.description} · ${claim.amount} ${claim.currency}`, claim.decision_note].filter(Boolean).join(' · '), dedupe: (u) => `exp-done:${claim.id}:${claim.status}:${u}` }));
}
