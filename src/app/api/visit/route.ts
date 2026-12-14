import { createClient as plain } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

// Page view counter for signed-out people and read-only visitors. Signed-in staff are not counted.
const done = () => new Response(null, { status: 204 });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return done();
  if (/bot|crawl|spider|slurp|preview|headless|lighthouse|monitor/i.test(request.headers.get('user-agent') ?? '')) return done();
  const b = await request.json().catch(() => null);
  if (!b || !UUID.test(b.v) || !UUID.test(b.s) || typeof b.p !== 'string') return done();

  const session = createClient();
  const { data: { user } } = await session.auth.getUser();
  if (user) {
    const { data: profile } = await session.from('profiles').select('read_only').eq('id', user.id).maybeSingle();
    if (!profile?.read_only) return done();
  }

  // Written without the visitor's token: a read-only account's own requests cannot write (0068).
  await plain(url, key, { auth: { persistSession: false } }).rpc('site_visit_record', {
    p_visitor: b.v, p_session: b.s,
    // Record numbers and codes in addresses are folded so that pages add up.
    p_path: b.p.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id').replace(/\/\d+(?=\/|$)/g, '/:id').replace(/^\/q\/.+/, '/q/:code'),
    p_source: typeof b.r === 'string' ? b.r : '',
    p_device: b.d,
    p_country: request.headers.get('x-vercel-ip-country') ?? '',
  });
  return done();
}
