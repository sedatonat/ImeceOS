import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import { tx } from '@/lib/tx';

/** Service worker: when the browser renews the subscription, replaces the old record with the new one (with the session cookie). */
export async function POST(req: Request) {
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse(tx('Unauthorized'), { status: 401 });
  const { old, sub } = await req.json().catch(() => ({} as any));
  if (!sub?.endpoint?.startsWith?.('https://') || !sub.keys?.p256dh || !sub.keys?.auth) return new NextResponse(tx('Invalid'), { status: 400 });
  const db = createAdminClient() ?? s;
  if (old) await db.from('push_subscriptions').delete().eq('endpoint', old).eq('user_id', user.id);
  // Another account's subscription cannot be taken over without matching browser keys (database rule, 0052).
  const { error } = await db.from('push_subscriptions').upsert({ user_id: user.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, fail_count: 0 }, { onConflict: 'endpoint' });
  if (error?.code === '42501') return new NextResponse(tx('The subscription belongs to another account'), { status: 409 });
  if (error && error.code !== '23505') return new NextResponse(tx('Could not save'), { status: 500 });
  return NextResponse.json({ ok: true });
}
