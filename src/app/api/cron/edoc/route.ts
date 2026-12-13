import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { drainOutbox, enqueueStatusChecks, pullInbox } from '@/lib/edoc/service';
import { tx } from '@/lib/tx';

// E-document queue (every 10 minutes): add a status query for those awaiting a reply, drain the queue, pull the inbox.
// Auth: only "Authorization: Bearer <CRON_SECRET>" (Vercel Cron sends it). The comparison is constant-time.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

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
  const checks = await enqueueStatusChecks(s);
  const queue = await drainOutbox(s, { limit: 100 });
  const inbox = await pullInbox(s);
  return NextResponse.json({ ok: true, checks, ...queue, inbox: inbox.received, inboxErrors: inbox.errors });
}
