'use server';
import { tx } from '@/lib/tx';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str } from '@/lib/form';
import { fail } from '@/lib/fail';
import { createAdminClient } from '@/lib/supabase/server';
import { pushToUser, pushReady } from '@/lib/push';

/** Marks everything, or one topic, as read. What still waits for a summary stays unread. */
export async function markRead(f: FormData) {
  const { supabase, user } = await requireActive();
  const topic = str(f, 'topic'), now = new Date().toISOString();
  const q = supabase.from('notifications').update({ read_at: now }).eq('user_id', user.id).is('read_at', null).or(`hold_until.is.null,hold_until.lte.${now}`);
  const { error } = await (topic ? q.eq('topic', topic) : q);
  if (error) fail(error);
  revalidatePath('/app', 'layout');
}

/** When a topic tells you: at once, morning summary, weekly summary or not at all. */
export async function setTiming(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('notice_set_timing', { p_topic: str(f, 'topic'), p_timing: str(f, 'timing') });
  if (error) fail(error);
  revalidatePath('/app', 'layout');
}

/** Dismiss all: every notification leaves the list (and counts as read); nothing is deleted. */
export async function dismissAll() {
  const { supabase, user } = await requireActive();
  const now = new Date().toISOString();
  await supabase.from('notifications').update({ read_at: now }).eq('user_id', user.id).is('read_at', null);
  const { error } = await supabase.from('notifications').update({ dismissed_at: now }).eq('user_id', user.id).is('dismissed_at', null);
  if (error) fail(error.message);
  revalidatePath('/app', 'layout');
}

export async function savePrefs(f: FormData) {
  const { supabase, user } = await requireActive();
  const cats = ['assigned', 'mention', 'due', 'follow', 'team'];
  const rows = cats.map((category) => ({ user_id: user.id, category, email: f.get(`${category}_email`) === 'on', push: f.get(`${category}_push`) === 'on' }));
  const { error } = await supabase.from('notify_prefs').upsert(rows, { onConflict: 'user_id,category' });
  if (error) fail(error.message);
  const t = (k: string, d: string) => (/^\d{2}:\d{2}$/.test(str(f, k) ?? '') ? str(f, k)! : d);
  const { error: e2 } = await supabase.from('notify_settings').upsert({ user_id: user.id, quiet_on: f.get('quiet_on') === 'on', quiet_from: t('quiet_from', '22:00'), quiet_to: t('quiet_to', '07:00'), digest_on: f.get('digest_on') === 'on' }, { onConflict: 'user_id' });
  if (e2) fail(e2.message);
  revalidatePath('/app/account/notifications');
}

// ───────── Push notification (web push) device registration ─────────
type Sub = { endpoint: string; keys?: { p256dh?: string; auth?: string } };
const okSub = (x: Sub) => typeof x?.endpoint === 'string' && x.endpoint.startsWith('https://') && !!x.keys?.p256dh && !!x.keys?.auth;

/** Registers this device. If the same browser was registered with another account before, it moves to this one; the browser keys
 *  (p256dh, auth) must match. Knowing only the address (endpoint) is not enough to take over another subscription (0052). */
export async function savePushSub(sub: Sub, label: string, ua: string) {
  const { supabase, user } = await requireActive();
  if (!okSub(sub)) fail(tx('Invalid subscription.'));
  const row = { user_id: user.id, endpoint: sub.endpoint, p256dh: sub.keys!.p256dh!, auth: sub.keys!.auth!, label: label.slice(0, 60), user_agent: ua.slice(0, 300), fail_count: 0 };
  const admin = createAdminClient();
  const { error } = admin
    ? await admin.from('push_subscriptions').upsert(row, { onConflict: 'endpoint' })
    : await supabase.from('push_subscriptions').insert(row);
  if (error?.code === '42501') fail(tx('This device registration belongs to another account.'));
  if (error && error.code !== '23505') fail(error.message);
  revalidatePath('/app/account/notifications');
}
export async function removePushSub(endpoint: string) {
  const { supabase, user } = await requireActive();
  await supabase.from('push_subscriptions').delete().eq('user_id', user.id).eq('endpoint', endpoint);
  revalidatePath('/app/account/notifications');
}
export async function removePushById(f: FormData) {
  const { supabase, user } = await requireActive();
  await supabase.from('push_subscriptions').delete().eq('user_id', user.id).eq('id', str(f, 'id')!);
  revalidatePath('/app/account/notifications');
}
/** Test notification to yourself: to all your registered devices. */
export async function testPush() {
  const { user } = await requireActive();
  if (!pushReady()) return { sent: 0, error: tx('VAPID keys are not configured on the server.') };
  const sent = await pushToUser(user.id, { title: tx('ImeceOS · test notification'), body: tx('Push notifications work on this device.'), url: '/app/account/notifications', tag: 'test' });
  return { sent, error: sent ? null : tx('No registered device found, or sending was refused.') };
}
