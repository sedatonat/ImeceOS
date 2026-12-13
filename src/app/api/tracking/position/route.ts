// K35 · Receiving positions from tracking devices (webhook). A telematics firm, GPS tracker, driver's phone
// or AirTag bridge sends positions here. Auth: "x-lg-token" header = LG_INGEST_TOKEN.
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { safeEqual } from '@/app/api/cron/auth';
import { tx } from '@/lib/tx';

const SRC: Record<string, string> = { TELEMATICS: 'TEL', GPS_TRACKER: 'GPS', PHONE: 'DRV', AIRTAG: 'TAG' };
type In = { tracker: string; lat: number; lng: number; ts?: string; speed?: number; accuracy?: number; place?: string };

export async function POST(req: Request) {
  const token = process.env.LG_INGEST_TOKEN;
  if (!token || !safeEqual(req.headers.get('x-lg-token') ?? '', token)) return NextResponse.json({ ok: false, error: tx('unauthorized') }, { status: 401 });
  const sb = createAdminClient();
  if (!sb) return NextResponse.json({ ok: false, error: tx('SUPABASE_SERVICE_ROLE_KEY is not set') }, { status: 500 });
  let body: In | In[];
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: tx('invalid JSON') }, { status: 400 }); }
  const items = (Array.isArray(body) ? body : [body]).slice(0, 500);
  let saved = 0; const errors: string[] = [];
  for (const it of items) {
    if (!it?.tracker || !Number.isFinite(+it.lat) || !Number.isFinite(+it.lng) || Math.abs(+it.lat) > 90 || Math.abs(+it.lng) > 180) { errors.push(tx('invalid record: {a}', { a: it?.tracker ?? '?' })); continue; }
    const { data: tr } = await sb.from('lg_tracker').select('code,kind,trip_code,active').or(`code.eq.${it.tracker.replace(/[^\w-]/g, '')},serial.eq.${it.tracker.replace(/[^\w-]/g, '')}`).limit(1).maybeSingle();
    if (!tr || !tr.active) { errors.push(tx('device not found or inactive: {tracker}', { tracker: it.tracker })); continue; }
    if (!tr.trip_code) { errors.push(tx('device is not linked to a trip: {tracker}', { tracker: it.tracker })); continue; }
    const ts = it.ts ? new Date(it.ts).toISOString() : new Date().toISOString();
    const src = SRC[tr.kind] ?? 'TEL';
    const speed = it.speed == null ? null : +it.speed;
    const { error } = await sb.from('lg_position_event').insert({ trip_code: tr.trip_code, tracker_code: tr.code, ts, lat: +it.lat, lng: +it.lng, place: it.place ?? null, source: src, speed_kmh: speed,
      event_type: tr.kind === 'AIRTAG' ? 'TAG' : speed != null && speed <= 3 ? 'STOP' : speed != null ? 'DRIVE' : null, accuracy_m: it.accuracy ?? null });
    if (error) { errors.push(error.message); continue; }
    await sb.from('lg_tracker').update({ last_fetch: ts }).eq('code', tr.code);
    if (tr.kind !== 'AIRTAG') await sb.from('lg_trip').update({ lat: +it.lat, lng: +it.lng, last_ping: ts, last_src: src === 'GPS' ? 'TEL' : src }).eq('code', tr.trip_code);
    saved++;
  }
  return NextResponse.json({ ok: errors.length === 0, saved, errors });
}
