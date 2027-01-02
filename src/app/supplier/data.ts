import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { humanError } from '@/lib/fail';
import { portal, type Home } from '@/lib/supplier';

export type Visitor = { supabase: ReturnType<typeof createClient>; home: Home | null; state: 'out' | 'supplier' | 'none' | 'closed' | 'staff'; email?: string };

/** Who is here, and everything on the start page of the firm. Layout and page share one question.
 *  `as`: a member of the company looks with the eyes of this firm; the database lets only those do it who may see prices, and only reads. */
export const visitor = cache(async (as?: string): Promise<Visitor> => {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, home: null, state: 'out' };
  const ask = () => supabase.rpc('sp_home', { p_as: as ?? null });
  let r = await ask();
  if (r.error?.code === '42501') {
    // First visit with this address, or a firm that was added in the meantime.
    const { data } = await supabase.rpc('sp_claim'), state = (data as { state: Visitor['state'] } | null)?.state ?? 'none';
    if (state !== 'supplier') return { supabase, home: null, state, email: user.email };
    r = await ask();
  }
  if (r.error) throw new Error(humanError(r.error));
  return { supabase, home: r.data as Home, state: 'supplier', email: user.email };
});

/** For the pages behind the sign-in: whoever is not in goes to the front page, and comes back afterwards. */
export async function inside(as: string | undefined, here: string) {
  const v = await visitor(as);
  if (!v.home) redirect(v.state === 'staff' ? '/app' : portal('', null, { next: here }));
  return { ...v, home: v.home };
}
