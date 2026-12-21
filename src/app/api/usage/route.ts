import { createClient } from '@/lib/supabase/server';
import { appOfPath } from '@/lib/apps';
import { foldPath } from '@/lib/visit-guard';

export const dynamic = 'force-dynamic';

// Use of the application by signed-in people: a screen was opened (view) or about 30 seconds of real activity (beat).
// Only the address and a number of seconds are kept: nothing a person typed or saw on the screen.
const done = () => new Response(null, { status: 204 });

/** Real modules keep their own key; the rest of the application is grouped into a few common areas. */
function areaOf(path: string): string {
  const p = path.split('?')[0].replace(/\/$/, '');
  if (p === '/app') return 'area_home';
  if (p === '/app/organization' || p.startsWith('/app/organization/')) return 'area_org';
  if (p === '/app/account' || p.startsWith('/app/account/')) return 'area_account';
  if (p === '/app/management' || p.startsWith('/app/management/')) return 'area_management';
  return appOfPath(p)?.key ?? 'other';
}

export async function POST(request: Request) {
  const b = await request.json().catch(() => null);
  if (!b || typeof b.p !== 'string' || !b.p.startsWith('/app')) return done();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return done();
  const path = foldPath(b.p);
  await supabase.rpc('usage_record', {
    p_path: path, p_module: areaOf(b.p),
    p_kind: b.k === 'beat' ? 'beat' : 'view', p_secs: typeof b.n === 'number' ? Math.round(b.n) : 0,
  });
  return done();
}
