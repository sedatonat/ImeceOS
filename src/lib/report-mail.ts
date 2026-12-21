// Sends one scheduled report mail. The mail carries a link to the report (opened after sign-in, with the
// reader's own rights); no report data leaves the application by mail.
import type { SupabaseClient } from '@supabase/supabase-js';
import { sendMail } from './mail';
import { REPORTS } from './reports';
import { REPORT_GRIDS } from './report-defs';
import { tx } from './tx';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function sendSchedule(db: SupabaseClient, s: any): Promise<string> {
  const rep = REPORTS.find((r) => r.key === s.report_key) ?? REPORT_GRIDS[s.report_key];
  let status = 'no_report';
  if (rep) {
    // Only active members of the schedule's own organisation receive it.
    const { data: members } = await db.from('org_members').select('user_id').eq('org_id', s.org_id).eq('status', 'active').in('user_id', s.recipient_ids ?? []);
    const { data: people } = await db.from('profiles').select('email').eq('status', 'active').in('id', (members ?? []).map((m: any) => m.user_id));
    if (!people?.length) status = 'no_recipient';
    else if (!process.env.RESEND_API_KEY) status = 'no_provider';
    else {
      const url = `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/app/reports?r=${encodeURIComponent(rep.key)}`;
      const html = `<p>${esc(s.mail_content || rep.title).replace(/\n/g, '<br>')}</p><p><a href="${url}">${esc(tx('Open the report: {title}', { title: rep.title }))}</a></p>`;
      const sent = await Promise.all(people.map((p: any) => sendMail(p.email, s.mail_subject || rep.title, html)));
      status = sent.every(Boolean) ? 'sent' : 'failed';
    }
  }
  await db.from('report_schedules').update({ last_try_at: new Date().toISOString(), last_try_status: status }).eq('id', s.id);
  return status;
}
