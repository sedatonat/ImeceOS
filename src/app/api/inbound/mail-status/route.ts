import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { verifySvix } from '@/lib/inbound';
import { tx } from '@/lib/tx';

// Resend webhook: a mail to a firm was delivered, or came back. The board of the RFQ shows it and the buyer is told about an address that does not work.
// Events to choose in Resend: email.delivered, email.bounced, email.failed, email.suppressed. Same signing secret check as the inbound mails.
export const dynamic = 'force-dynamic';
const STATE: Record<string, string> = { 'email.delivered': 'delivered', 'email.bounced': 'bounced', 'email.suppressed': 'bounced', 'email.failed': 'failed' };

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySvix(raw, req.headers, process.env.RESEND_STATUS_SECRET || process.env.RESEND_WEBHOOK_SECRET)) return new NextResponse(tx('Invalid signature'), { status: 401 });
  const ev = JSON.parse(raw || '{}'), state = STATE[ev?.type], id = ev?.data?.email_id;
  if (!state || typeof id !== 'string') return NextResponse.json({ ok: true, ignored: 'type' });
  const s = createAdminClient();
  if (!s) return new NextResponse(tx('SUPABASE_SERVICE_ROLE_KEY missing'), { status: 500 });
  const { data, error } = await s.rpc('rfq_mail_event', { p_provider: id, p_state: state, p_error: ev.data.bounce?.message ?? ev.data.failed?.reason ?? null });
  if (error) return new NextResponse(error.message, { status: 500 }); // the service tries again
  return NextResponse.json({ ok: true, known: !!data });
}
