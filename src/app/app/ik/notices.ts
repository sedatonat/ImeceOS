import type { SupabaseClient } from '@supabase/supabase-js';
import { notify } from '@/lib/notify';
import { fmtDate } from '@/lib/format';
import { LEAVE_KIND } from '@/lib/leave';

/*
 * İK ve masraf bildirimleri: alıcıyı kullanıcının oturumuyla (yetki kurallarıyla) buluruz, kaydı notify() yazar.
 * notify() başkası adına satırı "upsert + select" ile yazar; bildirim tablosu yalnız sahibine okunur, bu yüzden
 * kullanıcı oturumuyla başkasına bildirim düşmez. Sunucu anahtarı tanımlıysa yazmayı onunla yaparız.
 * Bildirim hiçbir zaman asıl işlemi bozmaz.
 */
// notify() writes with the server key itself and stamps the sender's organisation (src/lib/notify.ts).
const writer = (s: SupabaseClient) => s;
async function safe(run: () => Promise<unknown>) { try { await run(); } catch { /* bildirim işlemi durdurmaz */ } }

async function holders(s: SupabaseClient, key: string) {
  const { data } = await s.rpc('core_holders_of', { p_key: key });
  return ((data ?? []) as { user_id: string }[]).map((x) => x.user_id);
}

/** Yeni izin talebi → izin onaylayabilenler (talep edenin kendisi hariç). */
export async function leaveAsked(s: SupabaseClient, actorId: string, leave: { id: string; kind: string; start_date: string; end_date: string; days: number }, who: string, ownerUserId?: string | null) {
  await safe(async () => {
    const ids = (await holders(s, 'hr.leaves.decide')).filter((u) => u !== ownerUserId);
    await notify(writer(s), { event: 'approval', userIds: ids, actorId, link: '/app/ik?durum=pending', title: `İzin talebi onayınızı bekliyor · ${who}`,
      body: `${LEAVE_KIND[leave.kind] ?? leave.kind} izin · ${fmtDate(leave.start_date)} – ${fmtDate(leave.end_date)} · ${leave.days} iş günü`, dedupe: (u) => `leave-ask:${leave.id}:${u}` });
  });
}

/** İzin sonucu → izni isteyen kişi. */
export async function leaveDecided(s: SupabaseClient, actorId: string, leave: { id: string; status: string; start_date: string; end_date: string }, userId?: string | null) {
  if (!userId) return;
  await safe(() => notify(writer(s), { event: 'closed', userIds: [userId], actorId, link: '/app/ik', title: `İzin talebiniz ${leave.status === 'approved' ? 'onaylandı' : 'reddedildi'}`,
    body: `${fmtDate(leave.start_date)} – ${fmtDate(leave.end_date)}`, dedupe: (u) => `leave-done:${leave.id}:${u}` }));
}

/** Yeni masraf → masrafı onaylayabilenler (isteyen hariç). */
export async function expenseAsked(s: SupabaseClient, actorId: string, claim: { id: string; description: string; amount: number; currency: string }, who: string) {
  await safe(async () => {
    const ids = (await holders(s, 'maliyet.expenses.decide')).filter((u) => u !== actorId);
    await notify(writer(s), { event: 'approval', userIds: ids, actorId, link: '/app/maliyet/masraflar', title: `Masraf onayınızı bekliyor · ${who}`,
      body: `${claim.description} · ${claim.amount} ${claim.currency}`, dedupe: (u) => `exp-ask:${claim.id}:${u}` });
  });
}

/** Masraf sonucu → masrafı isteyen kişi. */
export async function expenseDecided(s: SupabaseClient, actorId: string, claim: { id: string; status: string; description: string; amount: number; currency: string; requested_by: string }) {
  await safe(() => notify(writer(s), { event: 'closed', userIds: [claim.requested_by], actorId, link: '/app/maliyet/masraflar', title: `Masraf talebiniz ${claim.status === 'approved' ? 'onaylandı' : 'reddedildi'}`,
    body: `${claim.description} · ${claim.amount} ${claim.currency}`, dedupe: (u) => `exp-done:${claim.id}:${claim.status}:${u}` }));
}
