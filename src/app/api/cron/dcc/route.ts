import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { dccNotify, orgUsers } from '@/lib/dcc-server';
import { addDays, today, daysLate, DCC_BASE } from '@/lib/dcc';

// DCC zamanlanmış görevi (günde bir, 08:00): cevap süresi yaklaşan / geçen yazılar, geciken inceleme görevleri, geciken VDRL sunumları.
// Authorization: Bearer <CRON_SECRET> ya da ?key=<CRON_SECRET>. On-prem: pg_cron + http ya da sistem cron'u ile çağrılır.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const u = new URL(req.url);
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && u.searchParams.get('key') !== secret)) return new NextResponse('Yetkisiz', { status: 401 });
  const s = createAdminClient();
  if (!s) return new NextResponse('SUPABASE_SERVICE_ROLE_KEY eksik', { status: 500 });
  const t = today(), soon = addDays(t, 2);
  const out = { mailSoon: 0, mailLate: 0, taskSoon: 0, taskLate: 0, vdr: 0 };

  // 1) Cevap bekleyen yazılar
  const { data: open } = await s.from('dc_mail_recipients').select('user_id, mail_id, dc_mail!dc_mail_recipients_mail_id_fkey!inner(id, number, subject, due_date, from_user, status, closed_at, response_type)').eq('kind', 'to').is('responded_at', null).eq('dc_mail.status', 'sent').is('dc_mail.closed_at', null).in('dc_mail.response_type', ['reply', 'action', 'approval']).lte('dc_mail.due_date', soon).limit(2000);
  const lateSenders = new Map<string, any>();
  for (const r of (open ?? []) as any[]) {
    const m = r.dc_mail;
    const late = m.due_date < t;
    out[late ? 'mailLate' : 'mailSoon'] += await dccNotify(s, { event: 'dc_due', userIds: [r.user_id], title: late ? `Cevap süresi geçti · ${m.number}` : `Cevap süresi yaklaşıyor · ${m.number}`, body: `${m.subject}\nCevap tarihi: ${m.due_date}${late ? ` (${daysLate(m.due_date)} gün gecikti)` : ''}`, link: `${DCC_BASE}/mail/${m.id}`, dedupe: (uid) => `dcdue:${m.id}:${uid}:${t}` });
    if (late && m.from_user) lateSenders.set(m.id, m);
  }
  for (const m of Array.from(lateSenders.values())) await dccNotify(s, { event: 'dc_due', userIds: [m.from_user], title: `Cevap gelmedi · ${m.number}`, body: `${m.subject}\nCevap tarihi ${m.due_date} geçti.`, link: `${DCC_BASE}/mail/${m.id}`, dedupe: (uid) => `dclate:${m.id}:${uid}:${t}` });

  // 2) İş akışı doküman-adımları (Aconex: termin yaklaşan / geciken incelemeler)
  const { data: steps } = await s.from('dc_wf_doc_steps').select('id, step_id, assignees, date_due, dc_review_steps(name), dc_reviews!inner(id, number, title, initiator, status)').eq('status', 'in_progress').eq('dc_reviews.status', 'active').lte('date_due', soon).limit(3000);
  const seen = new Set<string>();
  for (const x of (steps ?? []) as any[]) {
    const k = `${x.step_id}:${x.date_due}`; if (seen.has(k)) continue; seen.add(k);
    const due = x.date_due, late = due < t, w = x.dc_reviews;
    const link = `${DCC_BASE}/workflows/${w.id}/review?step=${x.step_id}`;
    out[late ? 'taskLate' : 'taskSoon'] += await dccNotify(s, { event: 'dc_due', userIds: x.assignees ?? [], title: late ? `İnceleme gecikti · ${w.number}` : `İnceleme termini yaklaşıyor · ${w.number}`, body: `${w.title}\n${x.dc_review_steps?.name} · termin ${due}`, link, dedupe: (uid) => `dcwf:${x.step_id}:${uid}:${t}` });
    if (late && w.initiator) await dccNotify(s, { event: 'dc_due', userIds: [w.initiator], title: `İnceleme adımı gecikti · ${w.number}`, body: `${w.title}\n${x.dc_review_steps?.name} · ${daysLate(due)} gün gecikti`, link: `${DCC_BASE}/workflows/${w.id}`, dedupe: (uid) => `dcwfi:${w.id}:${uid}:${t}` });
  }

  // 3) Geciken tedarikçi doküman sunumları (tedarikçi firmanın kontrolcülerine; haftada bir: pazartesi)
  if (new Date(t + 'T12:00:00Z').getUTCDay() === 1) {
    const { data: vdr } = await s.from('vdr_items').select('id, code, title, due_date:required_date, vendor_org_id, po:dc_sd_packages(number)').eq('submission_status', 'submission_required').lt('required_date', t).not('vendor_org_id', 'is', null).limit(2000);
    const byOrg = new Map<string, any[]>();
    (vdr ?? []).forEach((v: any) => byOrg.set(v.vendor_org_id, [...(byOrg.get(v.vendor_org_id) ?? []), v]));
    for (const [org, vs] of Array.from(byOrg.entries())) {
      out.vdr += await dccNotify(s, { event: 'dc_due', userIds: await orgUsers(s, org), title: `${vs.length} doküman sunumu gecikti`, body: vs.slice(0, 12).map((v) => `• ${v.po?.number} ${v.code} ${v.title} (${daysLate(v.due_date)} g)`).join('\n'), link: `${DCC_BASE}/supplier/items?st=submission_required`, dedupe: (uid) => `dcvdr:${org}:${uid}:${t}` });
    }
  }
  return NextResponse.json({ ok: true, ...out });
}
