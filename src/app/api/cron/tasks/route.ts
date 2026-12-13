import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { cronAuthorized } from '../auth';
import { addDays, recursOn, todayTR } from '@/lib/tasks';
import { spawnFromRecurrence } from '@/lib/tasks-server';
import { tx } from '@/lib/tx';

// Task management scheduled job (hourly):
//  1) Recurrence rules: "calendar based" rules whose time has come open a task for that day (once).
//  2) Due date: notification to the assignee for open tasks due tomorrow and late today (once a day, dedupe).
//  3) Stale: reminder to the assignee for open tasks not updated for 7 days, to the area lead at 14 days.
// Vercel Cron sends Authorization: Bearer <CRON_SECRET>. Manually: curl -H "Authorization: Bearer $CRON_SECRET" …/api/cron/tasks
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse(tx('Unauthorized'), { status: 401 });
  const s = createAdminClient();
  if (!s) return new NextResponse(tx('SUPABASE_SERVICE_ROLE_KEY missing'), { status: 500 });
  const day = todayTR();
  const hm = new Date().toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hour12: false });
  const out = { spawned: 0, due: 0, overdue: 0, stale: 0 };

  // 1) Recurring tasks
  const { data: rr } = await s.from('tm_recurrences').select('*').eq('active', true).eq('mode', 'on_schedule');
  for (const r of rr ?? []) {
    if (r.at_time > hm || !recursOn(r, day)) continue;
    if (await spawnFromRecurrence(s, r, day)) out.spawned++;
  }

  // 2–3) Notifications (once a day via dedupe_key)
  const { data: open } = await s.from('tm_items').select('id, key, title, assignee_id, due_date, updated_at, space_id').is('resolved_at', null).not('assignee_id', 'is', null).limit(20000);
  const { data: spaces } = await s.from('tm_spaces').select('id, lead_id');
  const lead = Object.fromEntries((spaces ?? []).map((x: any) => [x.id, x.lead_id]));
  const rows: any[] = [];
  for (const i of open ?? []) {
    const link = `/app/tasks/i/${i.key}`;
    if (i.due_date === addDays(day, 1)) { rows.push({ user_id: i.assignee_id, event: 'task_due', title: tx('Due tomorrow: {key}', { key: i.key }), body: i.title, link, dedupe_key: `tm-due-${i.id}-${day}` }); out.due++; }
    if (i.due_date && i.due_date < day) { rows.push({ user_id: i.assignee_id, event: 'task_overdue', title: tx('Late: {key}', { key: i.key }), body: `${i.title} · ${tx('due {date}', { date: i.due_date })}`, link, dedupe_key: `tm-over-${i.id}-${day}` }); out.overdue++; }
    const idle = Math.floor((Date.now() - Date.parse(i.updated_at)) / 864e5);
    if (idle === 7) { rows.push({ user_id: i.assignee_id, event: 'task_stale', title: tx('Not updated for 7 days: {key}', { key: i.key }), body: i.title, link, dedupe_key: `tm-stale7-${i.id}` }); out.stale++; }
    if (idle === 14 && lead[i.space_id]) { rows.push({ user_id: lead[i.space_id], event: 'task_stale', title: tx('Not updated for 14 days: {key}', { key: i.key }), body: i.title, link, dedupe_key: `tm-stale14-${i.id}` }); out.stale++; }
  }
  for (let k = 0; k < rows.length; k += 500) await s.from('notifications').upsert(rows.slice(k, k + 500), { onConflict: 'dedupe_key', ignoreDuplicates: true });
  return NextResponse.json({ ok: true, day, ...out });
}
