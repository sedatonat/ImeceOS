import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { cronAuthorized } from '../auth';
import { cronDue } from '@/lib/cron-expr';
import { sendSchedule } from '@/lib/report-mail';
import { tx } from '@/lib/tx';

// Scheduled report mails (daily). Auth: only "Authorization: Bearer <CRON_SECRET>".
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse(tx('Unauthorized'), { status: 401 });
  const s = createAdminClient();
  if (!s) return new NextResponse(tx('SUPABASE_SERVICE_ROLE_KEY missing'), { status: 500 });
  const { data, error } = await s.from('report_schedules').select('*').eq('is_disabled', false);
  if (error) return new NextResponse(error.message, { status: 500 });
  const out: string[] = [];
  for (const r of data ?? []) if (cronDue(r.period, r.last_try_at)) out.push(await sendSchedule(s, r));
  return NextResponse.json({ ok: true, tried: out.length, sent: out.filter((x) => x === 'sent').length });
}
