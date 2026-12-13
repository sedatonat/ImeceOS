import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { fetchTcmb, saveTcmbRates } from '@/lib/fx-tcmb';
import { tx } from '@/lib/tx';

// TCMB rates (business days after 15:45): today.xml is read, forex buying rates are written to exchange_rates.
// Auth: only "Authorization: Bearer <CRON_SECRET>". The comparison is constant-time.
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const digest = (s: string) => createHash('sha256').update(s).digest();
function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return timingSafeEqual(digest(req.headers.get('authorization') ?? ''), digest(`Bearer ${secret}`));
}

export async function GET(req: Request) {
  if (!authorized(req)) return new NextResponse(tx('Unauthorized'), { status: 401 });
  const s = createAdminClient();
  if (!s) return new NextResponse(tx('SUPABASE_SERVICE_ROLE_KEY missing'), { status: 500 });
  try {
    const b = await fetchTcmb();
    const r = await saveTcmbRates(s, b);
    return NextResponse.json({ ok: true, bulletin: b.bulletinNo, ...r });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
