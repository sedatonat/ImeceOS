import { NextResponse } from 'next/server';
import { humanError } from '@/lib/fail';
import { recall } from '@/lib/recall';
import { createClient } from '@/lib/supabase/server';

// Phone screen: what the phone keeps (GET) and the records it sends (POST). The database knows the record types and their rules (0128, 0140).
export const dynamic = 'force-dynamic';
const KIND = /^[a-z_]{2,20}$/, UUID = /^[0-9a-f-]{36}$/;
const say = (status: number, error?: string, code?: string) => NextResponse.json({ error, code }, { status });

async function signedIn() {
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  return user ? s : null;
}

export async function GET() {
  const s = await signedIn();
  if (!s) return say(401);
  const { data, error } = await s.rpc('field_start');
  return error ? say(500, humanError(error)) : NextResponse.json(data, { headers: { 'cache-control': 'no-store' } });
}

export async function POST(req: Request) {
  const s = await signedIn();
  if (!s) return say(401);
  const b = await req.json().catch(() => null);
  if (b?.photo) {
    if (!UUID.test(b.photo) || typeof b.path !== 'string') return say(400, 'photo');
    const { error } = await s.rpc('field_photo', { p_id: b.photo, p_path: b.path, p_size: Number(b.size) || 0 });
    return error ? refuse(error) : NextResponse.json({ ok: true });
  }
  if (!UUID.test(b?.id ?? '') || !KIND.test(b.kind) || typeof b.data !== 'object' || Number.isNaN(Date.parse(b.at))) return say(400, 'record');
  await recall(() => s.rpc('field_start')); // names of crews and the like go back as they are stored
  const { data, error } = await s.rpc('field_submit', { p_id: b.id, p_kind: b.kind, p_data: b.data, p_captured: b.at });
  return error ? refuse(error) : NextResponse.json(data);
}

/** A rule said no: 422, the phone shows the reason. Anything else (no connection to the database, overload) is worth another try: 503. */
function refuse(e: { code?: string; message: string }) {
  const rule = /^(P0|PH|22|23|42501)/.test(e.code ?? '');
  return rule ? say(422, humanError(e).replace(/^PHONE: /, ''), e.code) : say(503, humanError(e));
}
