import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { sendFirmMails, type FirmMail, type MailFacts } from '@/lib/supplier-mail';
import { cronAuthorized } from '../auth';
import { tx } from '@/lib/tx';

// Every morning: firms that owe a price for an RFQ closing within two days get a reminder, so the day before and on the same morning.
// Auth: only "Authorization: Bearer <CRON_SECRET>".
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse(tx('Unauthorized'), { status: 401 });
  const s = createAdminClient();
  if (!s) return new NextResponse(tx('SUPABASE_SERVICE_ROLE_KEY missing'), { status: 500 });
  const { data, error } = await s.rpc('rfq_remind_due');
  if (error) return new NextResponse(error.message, { status: 500 });
  let sent = 0, failed = 0;
  for (const x of (data ?? []) as { facts: MailFacts; mails: FirmMail[] }[]) { const r = await sendFirmMails(s, x.mails, 'reminder', x.facts, {}, 'rfq_mail_done'); sent += r.sent; failed += r.failed; }
  return NextResponse.json({ ok: true, rfqs: data?.length ?? 0, sent, failed });
}
