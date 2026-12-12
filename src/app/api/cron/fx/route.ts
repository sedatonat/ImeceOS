import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { fetchTcmb, saveTcmbRates } from '@/lib/fx-tcmb';

// TCMB kuru (iş günleri 15:45 sonrası): today.xml okunur, döviz alış kurları exchange_rates tablosuna yazılır.
// Yetki: yalnız "Authorization: Bearer <CRON_SECRET>". Karşılaştırma sabit sürelidir.
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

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
  try {
    const b = await fetchTcmb();
    const r = await saveTcmbRates(s, b);
    return NextResponse.json({ ok: true, bulletin: b.bulletinNo, ...r });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
