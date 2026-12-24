import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { cronAuthorized } from '../auth';
import { tx } from '@/lib/tx';

// Document control reminders: letters and review steps that are due or late, late vendor documents.
// The database writes one line a morning per person (dc_remind, also run by pg_cron); this address is for installations without pg_cron.
// Authorization: Bearer <CRON_SECRET> (?key= in the URL is rejected).
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse(tx('Unauthorized'), { status: 401 });
  const s = createAdminClient();
  if (!s) return new NextResponse(tx('SUPABASE_SERVICE_ROLE_KEY missing'), { status: 500 });
  const { data, error } = await s.rpc('dc_remind');
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, told: data });
}
