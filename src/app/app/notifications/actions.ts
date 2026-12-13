'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str } from '@/lib/form';
import { fail } from '@/lib/fail';
import { createAdminClient } from '@/lib/supabase/server';
import { pushToUser, pushReady } from '@/lib/push';

export async function markRead(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id');
  const q = supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', user.id).is('read_at', null);
  await (id ? q.eq('id', id) : q);
  revalidatePath('/app/notifications');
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

// ───────── Anlık bildirim (web push) cihaz kaydı ─────────
type Sub = { endpoint: string; keys?: { p256dh?: string; auth?: string } };
const okSub = (x: Sub) => typeof x?.endpoint === 'string' && x.endpoint.startsWith('https://') && !!x.keys?.p256dh && !!x.keys?.auth;

/** Bu cihazı kaydeder. Aynı tarayıcı daha önce başka hesapla kaydedildiyse bu hesaba geçer; bunun için tarayıcının
 *  anahtarları (p256dh, auth) eşleşmeli. Yalnız adresi (endpoint) bilen biri başkasının aboneliğini alamaz (0052). */
export async function savePushSub(sub: Sub, label: string, ua: string) {
  const { supabase, user } = await requireActive();
  if (!okSub(sub)) fail('Geçersiz abonelik.');
  const row = { user_id: user.id, endpoint: sub.endpoint, p256dh: sub.keys!.p256dh!, auth: sub.keys!.auth!, label: label.slice(0, 60), user_agent: ua.slice(0, 300), fail_count: 0 };
  const admin = createAdminClient();
  const { error } = admin
    ? await admin.from('push_subscriptions').upsert(row, { onConflict: 'endpoint' })
    : await supabase.from('push_subscriptions').insert(row);
  if (error?.code === '42501') fail('Bu cihaz kaydı başka bir hesaba ait.');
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
/** Kendine deneme bildirimi: tüm kayıtlı cihazlarına. */
export async function testPush() {
  const { user } = await requireActive();
  if (!pushReady()) return { sent: 0, error: 'Sunucuda VAPID anahtarları tanımlı değil.' };
  const sent = await pushToUser(user.id, { title: 'ImeceOS · deneme bildirimi', body: 'Anlık bildirimler bu cihazda çalışıyor.', url: '/app/account/notifications', tag: 'test' });
  return { sent, error: sent ? null : 'Kayıtlı cihaz bulunamadı ya da gönderim reddedildi.' };
}
