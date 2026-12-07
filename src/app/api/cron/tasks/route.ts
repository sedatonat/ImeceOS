import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { addDays, recursOn, todayTR } from '@/lib/tasks';
import { spawnFromRecurrence } from '@/lib/tasks-server';

// Görev yönetimi zamanlanmış işi (saatte bir):
//  1) Tekrar kuralları: saati gelen "takvime göre" kurallar o gün için görev açar (bir kez).
//  2) Termin: yarın biten ve bugün geciken açık görevler için atanana bildirim (günde bir, dedupe).
//  3) Durgun: 7 gündür güncellenmeyen açık görev için atanana, 14 günde alan liderine hatırlatma.
// Vercel Cron Authorization: Bearer <CRON_SECRET> gönderir. Elle: /api/cron/tasks?key=<CRON_SECRET>
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const u = new URL(req.url);
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && u.searchParams.get('key') !== secret)) return new NextResponse('Yetkisiz', { status: 401 });
  const s = createAdminClient();
  if (!s) return new NextResponse('SUPABASE_SERVICE_ROLE_KEY eksik', { status: 500 });
  const day = todayTR();
  const hm = new Date().toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hour12: false });
  const out = { spawned: 0, due: 0, overdue: 0, stale: 0 };

  // 1) Tekrar eden görevler
  const { data: rr } = await s.from('tm_recurrences').select('*').eq('active', true).eq('mode', 'on_schedule');
  for (const r of rr ?? []) {
    if (r.at_time > hm || !recursOn(r, day)) continue;
    if (await spawnFromRecurrence(s, r, day)) out.spawned++;
  }

  // 2–3) Bildirimler (dedupe_key ile günde bir)
  const { data: open } = await s.from('tm_items').select('id, key, title, assignee_id, due_date, updated_at, space_id').is('resolved_at', null).not('assignee_id', 'is', null).limit(20000);
  const { data: spaces } = await s.from('tm_spaces').select('id, lead_id');
  const lead = Object.fromEntries((spaces ?? []).map((x: any) => [x.id, x.lead_id]));
  const rows: any[] = [];
  for (const i of open ?? []) {
    const link = `/app/tasks/i/${i.key}`;
    if (i.due_date === addDays(day, 1)) { rows.push({ user_id: i.assignee_id, event: 'task_due', title: `Yarın termin: ${i.key}`, body: i.title, link, dedupe_key: `tm-due-${i.id}-${day}` }); out.due++; }
    if (i.due_date && i.due_date < day) { rows.push({ user_id: i.assignee_id, event: 'task_overdue', title: `Gecikti: ${i.key}`, body: `${i.title} · termin ${i.due_date}`, link, dedupe_key: `tm-over-${i.id}-${day}` }); out.overdue++; }
    const idle = Math.floor((Date.now() - Date.parse(i.updated_at)) / 864e5);
    if (idle === 7) { rows.push({ user_id: i.assignee_id, event: 'task_stale', title: `7 gündür güncellenmedi: ${i.key}`, body: i.title, link, dedupe_key: `tm-stale7-${i.id}` }); out.stale++; }
    if (idle === 14 && lead[i.space_id]) { rows.push({ user_id: lead[i.space_id], event: 'task_stale', title: `14 gündür güncellenmedi: ${i.key}`, body: i.title, link, dedupe_key: `tm-stale14-${i.id}` }); out.stale++; }
  }
  for (let k = 0; k < rows.length; k += 500) await s.from('notifications').upsert(rows.slice(k, k + 500), { onConflict: 'dedupe_key', ignoreDuplicates: true });
  return NextResponse.json({ ok: true, day, ...out });
}
