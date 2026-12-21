import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { runDemoChat } from '@/lib/demo-chat';
import { cronAuthorized } from '../auth';
import { tx } from '@/lib/tx';

// Demo company chat (working days, 08:30 Istanbul). Only when DEMO_CHAT_ORG_ID and ANTHROPIC_API_KEY are set.
// Auth: only "Authorization: Bearer <CRON_SECRET>". ?day=YYYY-MM-DD writes a past day (skipped if that day already has messages).
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse(tx('Unauthorized'), { status: 401 });
  const org = process.env.DEMO_CHAT_ORG_ID;
  if (!org) return NextResponse.json({ ok: true, skipped: 'DEMO_CHAT_ORG_ID not set' });
  if (!process.env.ANTHROPIC_API_KEY) return new NextResponse(tx('ANTHROPIC_API_KEY missing'), { status: 500 });
  const s = createAdminClient();
  if (!s) return new NextResponse(tx('SUPABASE_SERVICE_ROLE_KEY missing'), { status: 500 });
  const day = new URL(req.url).searchParams.get('day') ?? undefined;
  if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return new NextResponse('day', { status: 400 });
  try { return NextResponse.json({ ok: true, ...(await runDemoChat(s, org, { day })) }); }
  catch (e: any) { return NextResponse.json({ ok: false, error: e.message }, { status: 500 }); }
}
