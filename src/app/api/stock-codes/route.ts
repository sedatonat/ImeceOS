import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { audit } from '@/lib/audit';
import { CODE_SOURCE, codeStates, matchLines, MAX_LINES } from '@/lib/material-code';
import { fillSiteInfo } from '@/lib/site-code';
import { tx } from '@/lib/tx';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * A long list of materials: up to 100 lines, one material each. The site is asked for their codes; the approved ones that are new
 * here are added to the stock codes. One line adds at most one code, so a line that leaves something open does not bring a list.
 * The line stays with the code (`asked`), so that the caller finds its own material again.
 */
export async function POST(req: NextRequest) {
  const no = (message: string, status: number) => NextResponse.json({ error: message }, { status });
  if (!req.headers.get('content-type')?.startsWith('application/json')) return no(tx('The operation could not be completed.'), 415);
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return no(tx('You do not have permission for this action.'), 401);
  const { data: org } = await supabase.rpc('current_org');
  const { data: may } = await supabase.rpc('has_perm', { p_org: org, p_key: 'anaveri.stock_codes.change' });
  if (!may) return no(tx('You do not have permission for this action.'), 403);
  const body = await req.json().catch(() => null);
  const lines: string[] = Array.isArray(body?.lines) ? body.lines.map((x: unknown) => String(x ?? '').trim().slice(0, 300)) : [];
  if (!lines.length || lines.length > MAX_LINES || lines.some((x) => x.length < 2)) return no(tx('The operation could not be completed.'), 400);

  const { found, error, left } = await matchLines(lines);
  if (!found) return no(error!, 502);
  const all = [...new Set(found.flatMap((f) => f.codes.map((c) => c.code)))];
  const { data: have } = all.length ? await supabase.from('stock_codes').select('code').in('code', all) : { data: [] };
  const taken = new Set((have ?? []).map((r) => r.code as string));
  // Exact answers first, so that a loose line does not take the code of a line that names it.
  const got: ((typeof found)[number]['codes'][number] | null)[] = lines.map(() => null);
  for (const exact of [true, false]) found.forEach((f, i) => {
    const c = f.exact === exact ? f.codes.find((x) => !taken.has(x.code)) : undefined;
    if (c) { got[i] = c; taken.add(c.code); }
  });
  const fresh = got.flatMap((c) => (c ? [c] : []));
  if (fresh.length) {
    const { states, error: silent } = await codeStates(fresh.map((c) => c.code));
    if (!states) return no(silent!, 502);
    got.forEach((c, i) => { if (c && states.get(c.code) !== 'approved') got[i] = null; });
    const { data: units } = await supabase.from('units').select('code');
    const known = new Set((units ?? []).map((u) => u.code as string));
    const rows = got.flatMap((c, i) => (c ? [{ code: c.code, description: c.title, unit: c.unit && known.has(c.unit) ? c.unit : null, status: 'approved', attributes: { source: CODE_SOURCE, asked: lines[i] } }] : []));
    if (rows.length) {
      const { error: refused } = await supabase.from('stock_codes').insert(rows);
      if (refused) return no(refused.message, 409);
      await audit(supabase, user, 'master_import', 'stock_codes', { count: rows.length, source: CODE_SOURCE });
      await fillSiteInfo(supabase, rows.map((r) => r.code), Date.now() + 15_000);
    }
  }
  return NextResponse.json({ added: got.map((c) => c?.code ?? null), matched: found.map((f) => f.codes.length), left });
}
