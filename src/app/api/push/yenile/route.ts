import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';

/** Servis çalışanı: tarayıcı aboneliği yenilediğinde eski kaydı yenisiyle değiştirir (oturum çerezi ile). */
export async function POST(req: Request) {
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse('Yetkisiz', { status: 401 });
  const { old, sub } = await req.json().catch(() => ({} as any));
  if (!sub?.endpoint?.startsWith?.('https://') || !sub.keys?.p256dh || !sub.keys?.auth) return new NextResponse('Geçersiz', { status: 400 });
  const db = createAdminClient() ?? s;
  if (old) await db.from('push_subscriptions').delete().eq('endpoint', old).eq('user_id', user.id);
  await db.from('push_subscriptions').upsert({ user_id: user.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, fail_count: 0 }, { onConflict: 'endpoint' });
  return NextResponse.json({ ok: true });
}
