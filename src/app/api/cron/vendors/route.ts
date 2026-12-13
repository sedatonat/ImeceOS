import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { SOURCE, syncTradeArtery } from '@/lib/tradeartery';
import { cronAuthorized } from '../auth';
import { tx } from '@/lib/tx';

// TradeArtery vendor sync (daily). Only organisations that have already imported from the directory are synced.
// Auth: only "Authorization: Bearer <CRON_SECRET>".
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse(tx('Unauthorized'), { status: 401 });
  const s = createAdminClient();
  if (!s) return new NextResponse(tx('SUPABASE_SERVICE_ROLE_KEY missing'), { status: 500 });
  const { data: orgs, error } = await s.from('organizations').select('id');
  if (error) return new NextResponse(error.message, { status: 500 });
  const out: Record<string, unknown>[] = [];
  for (const o of orgs ?? []) {
    const { count } = await s.from('vendors').select('id', { count: 'exact', head: true }).eq('org_id', o.id).eq('source', SOURCE);
    if (!count) continue;
    try { out.push({ org: o.id, ...(await syncTradeArtery(s, o.id, { maxNew: 100, refresh: 80 })) }); }
    catch (e: any) { out.push({ org: o.id, error: e.message }); }
  }
  return NextResponse.json({ ok: true, out });
}
