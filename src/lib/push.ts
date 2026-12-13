import webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/server';

// Web Push (VAPID). Works directly in Android/Windows/Mac browsers; on iPhone/iPad it needs
// iOS 16.4+ and the site opened via "Add to Home Screen". Silently skipped when the keys are missing.
//   npx web-push generate-vapid-keys  →  NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY

export const pushReady = () => !!(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY);

let configured = false;
function setup() {
  if (configured) return true;
  if (!pushReady()) return false;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || `mailto:${process.env.NOTIFY_EMAIL || 'notify@example.com'}`, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  configured = true;
  return true;
}

export type PushMsg = { title: string; body?: string; url?: string; id?: string; tag?: string; critical?: boolean };

/** Sends to all devices of the person. Deletes expired (404/410) subscriptions. Returns the number of devices reached. */
export async function pushToUser(userId: string, m: PushMsg, admin?: SupabaseClient | null): Promise<number> {
  if (!setup()) return 0;
  const s = admin ?? createAdminClient();
  if (!s) return 0;
  const { data: subs } = await s.from('push_subscriptions').select('id, endpoint, p256dh, auth, fail_count').eq('user_id', userId);
  if (!subs?.length) return 0;
  const payload = JSON.stringify({ ...m, body: (m.body ?? '').slice(0, 240) });
  let ok = 0;
  await Promise.all(subs.map(async (x) => {
    try {
      await webpush.sendNotification({ endpoint: x.endpoint, keys: { p256dh: x.p256dh, auth: x.auth } }, payload, { TTL: m.critical ? 86400 : 4 * 3600, urgency: m.critical ? 'high' : 'normal', topic: m.tag?.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || undefined });
      ok++;
      await s.from('push_subscriptions').update({ last_ok_at: new Date().toISOString(), fail_count: 0 }).eq('id', x.id);
    } catch (e: any) {
      const code = e?.statusCode;
      if (code === 404 || code === 410 || (x.fail_count ?? 0) >= 9) await s.from('push_subscriptions').delete().eq('id', x.id);
      else await s.from('push_subscriptions').update({ fail_count: (x.fail_count ?? 0) + 1 }).eq('id', x.id);
    }
  }));
  return ok;
}
