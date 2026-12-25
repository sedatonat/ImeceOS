import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Puts a menu line among the person's own shortcuts, or takes it out. The database checks the address and the number. */
export async function POST(request: Request) {
  const b = await request.json().catch(() => null);
  if (typeof b?.href !== 'string') return new Response(null, { status: 400 });
  const { data, error } = await createClient().rpc('menu_star', { p_href: b.href, p_on: b.on === true });
  return error ? Response.json({ error: error.message }, { status: 400 }) : Response.json({ stars: data });
}
