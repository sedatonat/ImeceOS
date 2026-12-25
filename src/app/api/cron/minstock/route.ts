import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { cronAuthorized } from '../auth';
import { tx } from '@/lib/tx';

// Requisitions from the minimum stock. The database does it every morning (ms_order_run, 0170); this address is for installations without pg_cron.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse(tx('Unauthorized'), { status: 401 });
  const s = createAdminClient();
  if (!s) return new NextResponse(tx('SUPABASE_SERVICE_ROLE_KEY missing'), { status: 500 });
  const { data, error } = await s.rpc('ms_order_run');
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, mr: data });
}
