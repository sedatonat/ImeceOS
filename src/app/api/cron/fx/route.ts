import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { cronAuthorized } from '../auth';
import { tx } from '@/lib/tx';

// Rates of the central bank. The database fetches them itself (fx_fetch, 0170); this address is for installations without pg_cron or its "http" extension.
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse(tx('Unauthorized'), { status: 401 });
  const s = createAdminClient();
  if (!s) return new NextResponse(tx('SUPABASE_SERVICE_ROLE_KEY missing'), { status: 500 });
  const res = await fetch('https://www.tcmb.gov.tr/kurlar/today.xml', { cache: 'no-store' });
  if (!res.ok) return NextResponse.json({ ok: false, error: tx('TCMB responded {status}', { status: res.status }) }, { status: 502 });
  const { data, error } = await s.rpc('fx_take', { p_xml: await res.text() });
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 502 });
  return NextResponse.json({ ok: true, saved: data });
}
