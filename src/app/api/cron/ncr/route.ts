import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { cronAuthorized } from '../auth';
import { sendMail } from '@/lib/mail';
import { notify, assigneeUsers, teamUsers, inQuiet, ncrMail, escDays } from '@/lib/notify';
import { sevLabel, stageLabel } from '@/lib/ncr';
import { pushToUser, pushReady } from '@/lib/push';
import { ncrReplyTo } from '@/lib/inbound';
import { tx } from '@/lib/tx';
import { fmtDay } from '@/lib/format';

// NCR scheduled job (hourly, or once a day between 08:00 and 08:59 as in vercel.json): e-mails and push notifications held in quiet hours,
// due date reminder, delay + escalation, the 24-hour rule for "lead first" teams, daily summary (business days).
// The once-a-day run must fall into that hour: earlier there is no delay reminder and no summary.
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
const addDays = (date: string, n: number) => new Date(new Date(date + 'T12:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((new Date(b + 'T12:00:00Z').getTime() - new Date(a + 'T12:00:00Z').getTime()) / 86400000);

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse(tx('Unauthorized'), { status: 401 });
  const s = createAdminClient();
  if (!s) return new NextResponse(tx('SUPABASE_SERVICE_ROLE_KEY missing'), { status: 500 });
  const T = ist();
  const out: Record<string, number> = { mail: 0, push: 0, due: 0, overdue: 0, escalated: 0, fallback: 0, digest: 0 };

  // 1) Sessiz saatte bekletilen e-postalar
  const { data: pend } = await s.from('notifications').select('id, user_id, title, body, link, critical, ncr_id, ncr:ncr_id(number, title, location, severity, status, due_date)').eq('email_wanted', true).is('emailed_at', null).gte('created_at', new Date(Date.now() - 3 * 86400000).toISOString()).limit(300);
  if (pend?.length) {
    const uids = Array.from(new Set(pend.map((p) => p.user_id)));
    const [{ data: sets }, { data: profs }] = await Promise.all([s.from('notify_settings').select('*').in('user_id', uids), s.from('profiles').select('id, email').in('id', uids)]);
    for (const p of pend as any[]) {
      if (!p.critical && inQuiet(sets?.find((x) => x.user_id === p.user_id))) continue;
      const to = profs?.find((x) => x.id === p.user_id)?.email;
      const replyTo = ncrReplyTo(p.ncr_id, p.user_id);
      if (to) await sendMail(to, `${p.critical ? '[Kritik] ' : ''}${p.title}`, ncrMail({ title: p.title, intro: p.body ?? '', n: p.ncr, link: site() + (p.link ?? '/app/notifications'), reply: !!replyTo }), { replyTo });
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

  const { data: open } = await s.from('ncr').select('id, number, title, severity, status, due_date, location, project_id, created_by, org_id').not('status', 'in', '(closed,void,draft)');

  // 2) Due date reminder: 2 days and 1 day before, and on the due day
  for (const n of (open ?? []).filter((x) => x.due_date && x.due_date >= T.date && x.due_date <= addDays(T.date, 2))) {
    const left = daysBetween(T.date, n.due_date!);
    const { ids, viaTeam } = await assigneeUsers(s, n.id);
    out.due += await notify(s, { event: 'due', ncr: n, userIds: ids, viaTeam, title: `${n.number} · ${tx('due')} ${left === 0 ? tx('today') : left === 1 ? tx('tomorrow') : tx('in 2 days')}`, body: `${n.title} · ${stageLabel(n.status)}`, dedupe: (uid) => `due:${n.id}:${n.due_date}:${left}:${uid}` });
  }

  // 3) Delay (every day from 08:00) and escalation levels
  if (T.hour >= 8) {
    for (const n of (open ?? []).filter((x) => x.due_date && x.due_date < T.date)) {
      const late = daysBetween(n.due_date!, T.date), crit = n.severity === 'critical';
      const resp = await assigneeUsers(s, n.id);
      out.overdue += await notify(s, { event: 'overdue', ncr: n, userIds: resp.ids, viaTeam: resp.viaTeam, title: tx('{number} · {late} days late', { number: n.number, late }), body: `${n.title} · ${stageLabel(n.status)} · ${sevLabel(n.severity)}`, dedupe: (uid) => `overdue:${n.id}:${T.date}:${uid}` });
      const levels: { lvl: number; ids: string[]; to: string }[] = [];
      if (late >= escDays(1, crit)) levels.push({ lvl: 1, ids: await teamUsers(s, resp.teamCodes, 'lead'), to: tx('to the team lead') });
      if (late >= escDays(3, crit)) {
        const { data: q } = await s.from('teams').select('code').eq('project_id', n.project_id).ilike('department', 'Kalite%');
        levels.push({ lvl: 3, ids: await teamUsers(s, (q ?? []).map((x) => x.code), 'lead'), to: tx('to the project quality lead') });
      }
      if (late >= escDays(7, crit)) {
        const { data: pm } = await s.from('teams').select('code').eq('project_id', n.project_id).ilike('department', 'Proje%');
        const { data: qc } = await s.from('teams').select('code').eq('scope', 'central').ilike('department', 'Kalite%');
        levels.push({ lvl: 7, ids: await teamUsers(s, [...(pm ?? []), ...(qc ?? [])].map((x) => x.code), 'lead'), to: tx('to the project manager and head office quality') });
      }
      for (const L of levels) out.escalated += await notify(s, { event: 'overdue', ncr: n, userIds: L.ids, critical: crit, title: tx('Escalation · {number} {late} days late', { number: n.number, late }), body: tx('{title} · {stage} · sent {to}', { title: n.title, stage: stageLabel(n.status), to: L.to }), dedupe: (uid) => `esc:${n.id}:${L.lvl}:${uid}` });
    }
  }

  // 4) "Lead first" teams: to all members if the lead has not read the assignment notification within 24 hours
  const { data: tAsg } = await s.from('ncr_assignees').select('ncr_id, ref').eq('kind', 'team').eq('role', 'responsible').in('ncr_id', (open ?? []).map((n) => n.id).concat('00000000-0000-0000-0000-000000000000'));
  const { data: tRoute } = await s.from('teams').select('code, route_mode').in('code', Array.from(new Set((tAsg ?? []).map((x) => x.ref))).concat('__'));
  for (const a of tAsg ?? []) {
    if ((tRoute ?? []).find((t) => t.code === a.ref)?.route_mode !== 'lead_first') continue;
    const leads = await teamUsers(s, [a.ref], 'lead');
    if (!leads.length) continue;
    const { data: ns } = await s.from('notifications').select('read_at, created_at').eq('ncr_id', a.ncr_id).in('user_id', leads).in('event', ['assigned', 'pending']).order('created_at').limit(20);
    if (!ns?.length || ns.some((x) => x.read_at) || Date.now() - new Date(ns[0].created_at).getTime() < 86400000) continue;
    const n = (open ?? []).find((x) => x.id === a.ncr_id)!;
    const all = (await teamUsers(s, [a.ref], 'all')).filter((x) => !leads.includes(x));
    out.fallback += await notify(s, { event: 'assigned', ncr: n, userIds: all, viaTeam: new Set(all), title: tx('{number} assigned to your team · {title}', { number: n.number, title: n.title }), body: tx('Sent to the whole team because the team lead did not open it within 24 hours.'), dedupe: (uid) => `fallback:${n.id}:${a.ref}:${uid}` });
  }

  // 5) Daily summary (business days, in the first run between 08:00 and 08:59)
  if (T.weekday && T.hour === 8 && process.env.RESEND_API_KEY) {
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
