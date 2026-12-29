import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { CODE_SOURCE, codesConnected } from '@/lib/material-code';
import { fillSiteInfo } from '@/lib/site-code';
import { tx } from '@/lib/tx';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const BATCH = 200;

/** Fills full codes and label numbers of approved stock codes that have none yet, one batch a call. `left`: still waiting. */
export async function POST(req: NextRequest) {
  const no = (message: string, status: number) => NextResponse.json({ error: message }, { status });
  if (!req.headers.get('content-type')?.startsWith('application/json')) return no(tx('The operation could not be completed.'), 415);
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return no(tx('You do not have permission for this action.'), 401);
  const { data: org } = await supabase.rpc('current_org');
  const { data: may } = await supabase.rpc('has_perm', { p_org: org, p_key: 'anaveri.stock_codes.change' });
  if (!may) return no(tx('You do not have permission for this action.'), 403);
  if (!codesConnected()) return no(tx('The connection to malzemekodu.com is not set up yet.'), 409);
  const waiting = () => supabase.from('stock_codes').select('code', { count: 'exact' }).is('site_info', null).eq('status', 'approved').eq('attributes->>source', CODE_SOURCE).order('code').limit(BATCH);
  const { data, error: unread } = await waiting();
  if (unread) return no(unread.message, 500);
  const result = await fillSiteInfo(supabase, (data ?? []).map((r) => r.code as string));
  const { count } = await waiting();
  return NextResponse.json({ ...result, left: count ?? 0 }, { status: result.error ? 502 : 200 });
}
