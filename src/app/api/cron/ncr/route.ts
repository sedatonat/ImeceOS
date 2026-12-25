import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { cronAuthorized } from '../auth';
import { sendMail } from '@/lib/mail';
import { inQuiet, ncrMail } from '@/lib/notify';
import { stageLabel } from '@/lib/ncr';
import { pushToUser, pushReady } from '@/lib/push';
import { ncrReplyTo } from '@/lib/inbound';
import { tx } from '@/lib/tx';
import { fmtDay } from '@/lib/format';

// What needs a mail service or phone keys: e-mails and push notifications held in quiet hours, and the daily summary (business days).
// The once-a-day run of vercel.json must fall between 08:00 and 08:59, otherwise there is no summary.
// Vercel Cron sends Authorization: Bearer <CRON_SECRET>. Manually: curl -H "Authorization: Bearer $CRON_SECRET" …/api/cron/ncr
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const site = () => process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
const ist = () => {
  const d = new Date();
  const date = d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const hour = Number(d.toLocaleString('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', hour12: false }));
  const wd = new Date(date + 'T12:00:00Z').getUTCDay();
  return { date, hour, weekday: wd >= 1 && wd <= 5 };
};

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse(tx('Unauthorized'), { status: 401 });
  const s = createAdminClient();
  if (!s) return new NextResponse(tx('SUPABASE_SERVICE_ROLE_KEY missing'), { status: 500 });
  const T = ist();
  const out: Record<string, number> = { told: 0, mail: 0, push: 0, digest: 0 };

  // Due, late and raised records: the database tells them by itself (nc_remind, 0170). Asked here too for installations without pg_cron; a second call of the day adds nothing.
  out.told = (await s.rpc('nc_remind')).data ?? 0;

  // 1) E-mails held in quiet hours
  const { data: pend } = await s.from('notifications').select('id, user_id, title, body, link, critical, ncr_id, ncr:ncr_id(number, title, location, severity, status, due_date)').eq('email_wanted', true).is('emailed_at', null).gte('created_at', new Date(Date.now() - 3 * 86400000).toISOString()).limit(300);
  if (pend?.length) {
    const uids = Array.from(new Set(pend.map((p) => p.user_id)));
    const [{ data: sets }, { data: profs }] = await Promise.all([s.from('notify_settings').select('*').in('user_id', uids), s.from('profiles').select('id, email').in('id', uids)]);
    for (const p of pend as any[]) {
      if (!p.critical && inQuiet(sets?.find((x) => x.user_id === p.user_id))) continue;
      const to = profs?.find((x) => x.id === p.user_id)?.email;
      const replyTo = ncrReplyTo(p.ncr_id, p.user_id);
      if (to) await sendMail(to, `${p.critical ? `[${tx('Critical')}] ` : ''}${p.title}`, ncrMail({ title: p.title, intro: p.body ?? '', n: p.ncr, link: site() + (p.link ?? '/app/notifications'), reply: !!replyTo }), { replyTo });
      await s.from('notifications').update({ emailed_at: new Date().toISOString() }).eq('id', p.id);
      out.mail++;
    }
  }

  // 1b) Push notifications held in quiet hours (last 24 hours; older ones count as stale)
  if (pushReady()) {
    const { data: pp } = await s.from('notifications').select('id, user_id, title, body, link, critical, ncr_id, read_at').eq('push_wanted', true).is('pushed_at', null).gte('created_at', new Date(Date.now() - 86400000).toISOString()).limit(300);
    if (pp?.length) {
      const { data: sets } = await s.from('notify_settings').select('*').in('user_id', Array.from(new Set(pp.map((p) => p.user_id))));
      for (const p of pp) {
        if (p.read_at) { await s.from('notifications').update({ pushed_at: new Date().toISOString() }).eq('id', p.id); continue; } // already seen
        if (!p.critical && inQuiet(sets?.find((x) => x.user_id === p.user_id))) continue;
        out.push += await pushToUser(p.user_id, { id: p.id, title: p.title, body: p.body ?? '', url: p.link ?? '/app/notifications', tag: p.ncr_id ? `ncr-${p.ncr_id}` : undefined, critical: p.critical }, s);
        await s.from('notifications').update({ pushed_at: new Date().toISOString() }).eq('id', p.id);
      }
    }
  }

  // 3) Daily summary (business days, in the first run between 08:00 and 08:59)
  if (T.weekday && T.hour === 8 && process.env.RESEND_API_KEY) {
  const { data: open } = await s.from('ncr').select('id, number, title, severity, status, due_date, location, project_id, created_by, org_id').not('status', 'in', '(closed,void,draft)');
    const { data: users } = await s.from('profiles').select('id, email, first_name').eq('status', 'active');
    const { data: sets } = await s.from('notify_settings').select('*');
    const { data: mem } = await s.from('team_members').select('team_code, user_id, org_id');
    const { data: asg } = await s.from('ncr_assignees').select('ncr_id, kind, ref').eq('role', 'responsible').in('ncr_id', (open ?? []).map((n) => n.id).concat('00000000-0000-0000-0000-000000000000'));
    for (const p of users ?? []) {
      const st = sets?.find((x) => x.user_id === p.id);
      if (st && (!st.digest_on || st.last_digest_on === T.date)) continue;
      const teams = (mem ?? []).filter((m) => m.user_id === p.id);
      const mine = (open ?? []).filter((n) => (asg ?? []).some((a) => a.ncr_id === n.id && ((a.kind === 'user' && a.ref === p.id) || (a.kind === 'team' && teams.some((m) => m.team_code === a.ref && m.org_id === n.org_id)))));
      if (!mine.length) continue;
      const late = mine.filter((n) => n.due_date && n.due_date < T.date), today = mine.filter((n) => n.due_date === T.date);
      const li = (n: any) => `<li style="margin:4px 0"><a href="${site()}/app/site/ncr/${n.id}" style="color:#83652E">${n.number}</a> · ${n.title} · ${stageLabel(n.status)}${n.due_date ? `${tx(' · due {date}', { date: fmtDay(n.due_date) })}` : ''}</li>`;
      const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px"><p style="font-family:Menlo,monospace;letter-spacing:.18em;color:#83652E">ImeceOS</p><h1 style="font-size:20px">${tx('Good morning {name} · NCR summary', { name: p.first_name ?? '' })}</h1>
        ${late.length ? `<h2 style="font-size:15px;color:#B33434">${tx('Late · {n}', { n: late.length })}</h2><ul>${late.map(li).join('')}</ul>` : ''}${today.length ? `<h2 style="font-size:15px">${tx('Due today · {n}', { n: today.length })}</h2><ul>${today.map(li).join('')}</ul>` : ''}
        <h2 style="font-size:15px">${tx('Open with you / your team · {n}', { n: mine.length })}</h2><ul>${mine.slice(0, 30).map(li).join('')}</ul><p style="font-size:12px;color:#5B6472"><a href="${site()}/app/account/notifications" style="color:#83652E">${tx('Notification preferences')}</a></p></div>`;
      if (await sendMail(p.email, `${tx('NCR daily summary · {n} open', { n: mine.length })}${late.length ? tx(' · {length} overdue', { length: late.length }) : ''}`, html)) out.digest++;
      await s.from('notify_settings').upsert({ user_id: p.id, last_digest_on: T.date }, { onConflict: 'user_id' });
    }
  }
  return NextResponse.json({ ok: true, at: new Date().toISOString(), ...out });
}
