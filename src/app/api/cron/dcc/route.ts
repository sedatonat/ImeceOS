import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { cronAuthorized } from '../auth';
import { dccNotify, orgUsers } from '@/lib/dcc-server';
import { addDays, today, daysLate, DCC_BASE } from '@/lib/dcc';
import { tx } from '@/lib/tx';

// DCC scheduled job (daily, 08:00): letters with approaching / passed reply dates, late review tasks, late VDRL submissions.
// Authorization: Bearer <CRON_SECRET> (?key= in the URL is rejected). On-prem: called with pg_cron + http or the system cron.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse(tx('Unauthorized'), { status: 401 });
  const s = createAdminClient();
  if (!s) return new NextResponse(tx('SUPABASE_SERVICE_ROLE_KEY missing'), { status: 500 });
  const t = today(), soon = addDays(t, 2);
  const out = { mailSoon: 0, mailLate: 0, taskSoon: 0, taskLate: 0, vdr: 0 };

  // 1) Letters awaiting a reply
  const { data: open } = await s.from('dc_mail_recipients').select('user_id, mail_id, dc_mail!dc_mail_recipients_mail_id_fkey!inner(id, number, subject, due_date, from_user, status, closed_at, response_type)').eq('kind', 'to').is('responded_at', null).eq('dc_mail.status', 'sent').is('dc_mail.closed_at', null).in('dc_mail.response_type', ['reply', 'action', 'approval']).lte('dc_mail.due_date', soon).limit(2000);
  const lateSenders = new Map<string, any>();
  for (const r of (open ?? []) as any[]) {
    const m = r.dc_mail;
    const late = m.due_date < t;
    out[late ? 'mailLate' : 'mailSoon'] += await dccNotify(s, { event: 'dc_due', userIds: [r.user_id], title: late ? tx('Reply date passed · {number}', { number: m.number }) : tx('Reply date approaching · {number}', { number: m.number }), body: tx('{subject}\nReply date: {due_date}{a}', { subject: m.subject, due_date: m.due_date, a: late ? tx(' ({a} days late)', { a: daysLate(m.due_date) }) : '' }), link: `${DCC_BASE}/mail/${m.id}`, dedupe: (uid) => `dcdue:${m.id}:${uid}:${t}` });
    if (late && m.from_user) lateSenders.set(m.id, m);
  }
  for (const m of Array.from(lateSenders.values())) await dccNotify(s, { event: 'dc_due', userIds: [m.from_user], title: tx('No reply received · {number}', { number: m.number }), body: tx('{subject}\nReply date {due_date} has passed.', { subject: m.subject, due_date: m.due_date }), link: `${DCC_BASE}/mail/${m.id}`, dedupe: (uid) => `dclate:${m.id}:${uid}:${t}` });

  // 2) Workflow document steps (Aconex: reviews approaching due / late)
  const { data: steps } = await s.from('dc_wf_doc_steps').select('id, step_id, assignees, date_due, dc_review_steps(name), dc_reviews!inner(id, number, title, initiator, status)').eq('status', 'in_progress').eq('dc_reviews.status', 'active').lte('date_due', soon).limit(3000);
  const seen = new Set<string>();
  for (const x of (steps ?? []) as any[]) {
    const k = `${x.step_id}:${x.date_due}`; if (seen.has(k)) continue; seen.add(k);
    const due = x.date_due, late = due < t, w = x.dc_reviews;
    const link = `${DCC_BASE}/workflows/${w.id}/review?step=${x.step_id}`;
    out[late ? 'taskLate' : 'taskSoon'] += await dccNotify(s, { event: 'dc_due', userIds: x.assignees ?? [], title: late ? tx('Review late · {number}', { number: w.number }) : tx('Review due date approaching · {number}', { number: w.number }), body: `${w.title}\n${x.dc_review_steps?.name} · ${tx('due {date}', { date: due })}`, link, dedupe: (uid) => `dcwf:${x.step_id}:${uid}:${t}` });
    if (late && w.initiator) await dccNotify(s, { event: 'dc_due', userIds: [w.initiator], title: tx('Review step late · {number}', { number: w.number }), body: tx('{title}\n{name} · {a} days late', { title: w.title, name: x.dc_review_steps?.name, a: daysLate(due) }), link: `${DCC_BASE}/workflows/${w.id}`, dedupe: (uid) => `dcwfi:${w.id}:${uid}:${t}` });
  }

  // 3) Late vendor document submissions (to the vendor company's controllers; weekly: Mondays)
  if (new Date(t + 'T12:00:00Z').getUTCDay() === 1) {
    const { data: vdr } = await s.from('vdr_items').select('id, code, title, due_date:required_date, vendor_org_id, po:dc_sd_packages(number)').eq('submission_status', 'submission_required').lt('required_date', t).not('vendor_org_id', 'is', null).limit(2000);
    const byOrg = new Map<string, any[]>();
    (vdr ?? []).forEach((v: any) => byOrg.set(v.vendor_org_id, [...(byOrg.get(v.vendor_org_id) ?? []), v]));
    for (const [org, vs] of Array.from(byOrg.entries())) {
      out.vdr += await dccNotify(s, { event: 'dc_due', userIds: await orgUsers(s, org), title: tx('{length} document submissions are late', { length: vs.length }), body: vs.slice(0, 12).map((v) => `• ${v.po?.number} ${v.code} ${v.title} (${daysLate(v.due_date)} g)`).join('\n'), link: `${DCC_BASE}/supplier/items?st=submission_required`, dedupe: (uid) => `dcvdr:${org}:${uid}:${t}` });
    }
  }
  return NextResponse.json({ ok: true, ...out });
}
