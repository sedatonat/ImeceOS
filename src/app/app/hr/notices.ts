import { tx } from '@/lib/tx';
import type { SupabaseClient } from '@supabase/supabase-js';
import { notify } from '@/lib/notify';
import { fmtDate } from '@/lib/format';
import { LEAVE_KIND } from '@/lib/leave';

/*
 * HR and expense notifications: recipients are found with the user's session (authorization rules), notify() writes the record.
 * notify() writes a row on someone else's behalf with "upsert + select"; the notification table is readable only by its owner, so
 * a user session cannot drop a notification on someone else. If a server key is defined we write with it.
 * A notification never breaks the main operation.
 */
// notify() writes with the server key itself and stamps the sender's organisation (src/lib/notify.ts).
const writer = (s: SupabaseClient) => s;
async function safe(run: () => Promise<unknown>) { try { await run(); } catch { /* a notification does not stop the operation */ } }

async function holders(s: SupabaseClient, key: string) {
  const { data } = await s.rpc('core_holders_of', { p_key: key });
  return ((data ?? []) as { user_id: string }[]).map((x) => x.user_id);
}

/** New leave request → those who can approve leave (excluding the requester). */
export async function leaveAsked(s: SupabaseClient, actorId: string, leave: { id: string; kind: string; start_date: string; end_date: string; days: number }, who: string, ownerUserId?: string | null) {
  await safe(async () => {
    const ids = (await holders(s, 'hr.leaves.decide')).filter((u) => u !== ownerUserId);
    await notify(writer(s), { event: 'approval', userIds: ids, actorId, link: '/app/hr?durum=pending', title: tx('Leave request awaiting your approval · {who}', { who }),
      body: `${LEAVE_KIND[leave.kind] ?? leave.kind} · ${fmtDate(leave.start_date)} – ${fmtDate(leave.end_date)} · ${tx('{n} working days', { n: leave.days })}`, dedupe: (u) => `leave-ask:${leave.id}:${u}` });
  });
}

/** Leave result → the person who requested the leave. */
export async function leaveDecided(s: SupabaseClient, actorId: string, leave: { id: string; status: string; start_date: string; end_date: string }, userId?: string | null) {
  if (!userId) return;
  await safe(() => notify(writer(s), { event: 'closed', userIds: [userId], actorId, link: '/app/hr', title: leave.status === 'approved' ? tx('Your leave request was approved') : tx('Your leave request was rejected'),
    body: `${fmtDate(leave.start_date)} – ${fmtDate(leave.end_date)}`, dedupe: (u) => `leave-done:${leave.id}:${u}` }));
}

/** New expense → those who can approve the expense (excluding the requester). */
export async function expenseAsked(s: SupabaseClient, actorId: string, claim: { id: string; description: string; amount: number; currency: string }, who: string) {
  await safe(async () => {
    const ids = (await holders(s, 'maliyet.expenses.decide')).filter((u) => u !== actorId);
    await notify(writer(s), { event: 'approval', userIds: ids, actorId, link: '/app/cost/expenses', title: tx('Expense awaiting your approval · {who}', { who }),
      body: `${claim.description} · ${claim.amount} ${claim.currency}`, dedupe: (u) => `exp-ask:${claim.id}:${u}` });
  });
}

/** Expense result → the person who requested the expense. */
export async function expenseDecided(s: SupabaseClient, actorId: string, claim: { id: string; status: string; description: string; amount: number; currency: string; requested_by: string }) {
  await safe(() => notify(writer(s), { event: 'closed', userIds: [claim.requested_by], actorId, link: '/app/cost/expenses', title: claim.status === 'approved' ? tx('Your expense claim was approved') : tx('Your expense claim was rejected'),
    body: `${claim.description} · ${claim.amount} ${claim.currency}`, dedupe: (u) => `exp-done:${claim.id}:${claim.status}:${u}` }));
}
