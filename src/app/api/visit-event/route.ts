import { createClient as plain } from '@supabase/supabase-js';
import { countable, foldPath, UUID } from '@/lib/visit-guard';

export const dynamic = 'force-dynamic';

// Sign-up steps and clicks of outside visitors. Same rules as /api/visit: no cookie, no typed text, staff are skipped.
const done = () => new Response(null, { status: 204 });
const KINDS = ['scroll_50', 'signup_open', 'signup_start', 'signup_done'];

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return done();
  const b = await request.json().catch(() => null);
  if (!b || !UUID.test(b.s) || typeof b.p !== 'string' || !b.p.startsWith('/')) return done();
  if (!(await countable(request))) return done();
  const db = plain(url, key, { auth: { persistSession: false } });
  const path = foldPath(b.p);
  if (b.t === 'click') {
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
    const x = n(b.x), y = n(b.y);
    if (x === null || y === null) return done();
    await db.rpc('site_click_record', { p_session: b.s, p_path: path, p_x: x, p_y: y, p_device: b.d, p_target: typeof b.g === 'string' ? b.g : '' });
  } else if (UUID.test(b.v) && KINDS.includes(b.k)) {
    await db.rpc('site_event_record', { p_visitor: b.v, p_session: b.s, p_path: path, p_kind: b.k });
  }
  return done();
}
