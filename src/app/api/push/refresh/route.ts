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
  // Başka hesabın aboneliği, tarayıcı anahtarları eşleşmeden devralınamaz (veritabanı kuralı, 0052).
  const { error } = await db.from('push_subscriptions').upsert({ user_id: user.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, fail_count: 0 }, { onConflict: 'endpoint' });
  if (error?.code === '42501') return new NextResponse('Abonelik başka bir hesaba ait', { status: 409 });
  if (error && error.code !== '23505') return new NextResponse('Kaydedilemedi', { status: 500 });
  return NextResponse.json({ ok: true });
}
