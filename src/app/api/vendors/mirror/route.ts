import { createClient } from '@/lib/supabase/server';
import { SOURCE, directoryMark, syncTradeArtery } from '@/lib/tradeartery';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Firms added or changed on TradeArtery come over by themselves: an open page asks from time to time (DirectoryWatch).
// `mark` is the version of the list this browser saw last. If the site still has that one, nothing is read or written.
const nothing = () => new Response(null, { status: 204 });

export async function POST(request: Request) {
  const b = await request.json().catch(() => null);
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return nothing();
  const { data: org } = await supabase.rpc('current_org');
  if (!org) return nothing();
  const { data: may } = await supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.vendors.change' });
  if (!may) return nothing();
  const mark = await directoryMark();
  if (!mark || mark === b?.mark) return Response.json({ mark: b?.mark ?? null, changed: false });
  // An organisation that never took the directory over keeps its own list; the button on the vendor list starts it.
  const { data: one } = await supabase.from('vendors').select('id').eq('source', SOURCE).not('source_hash', 'is', null).limit(1);
  if (!one?.length) return nothing();
  try {
    const r = await syncTradeArtery(supabase, org as string);
    return Response.json({ mark: r.failed ? null : mark, changed: r.added + r.updated + r.linked + r.removed > 0 });
  } catch { return nothing(); } // the site cannot be reached: asked again later
}
