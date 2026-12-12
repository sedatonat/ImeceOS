import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { drainOutbox, enqueueStatusChecks, pullInbox } from '@/lib/edoc/service';

// E-belge kuyruğu (10 dakikada bir): yanıt bekleyenlere durum sorgusu ekle, kuyruğu boşalt, gelen kutusunu çek.
// Yetki: yalnız "Authorization: Bearer <CRON_SECRET>" (Vercel Cron bunu gönderir). Karşılaştırma sabit sürelidir.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const digest = (s: string) => createHash('sha256').update(s).digest();
function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return timingSafeEqual(digest(req.headers.get('authorization') ?? ''), digest(`Bearer ${secret}`));
}

export async function GET(req: Request) {
  if (!authorized(req)) return new NextResponse('Yetkisiz', { status: 401 });
  const s = createAdminClient();
  if (!s) return new NextResponse('SUPABASE_SERVICE_ROLE_KEY eksik', { status: 500 });
  const checks = await enqueueStatusChecks(s);
  const queue = await drainOutbox(s, { limit: 100 });
  const inbox = await pullInbox(s);
  return NextResponse.json({ ok: true, checks, ...queue, inbox: inbox.received, inboxErrors: inbox.errors });
}
