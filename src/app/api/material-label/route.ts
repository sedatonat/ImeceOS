import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { labelOf, labelSheet, sheetChoices } from '@/lib/material-label';
import type { SiteInfo } from '@/lib/material-code';
import { tx, uiLang } from '@/lib/tx';

export const dynamic = 'force-dynamic';

/** Material labels of stock codes: ?codes=A,B (and format, condition, brand, copies, skip). */
export async function GET(req: NextRequest) {
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse(tx('Unauthorized'), { status: 401 });
  const q = req.nextUrl.searchParams;
  const codes = [...new Set((q.get('codes') ?? '').split(',').map((c) => c.trim()).filter(Boolean))].slice(0, 200);
  const { data } = codes.length ? await s.from('stock_codes').select('code, description, site_info').in('code', codes) : { data: [] };
  const byCode = new Map((data ?? []).map((r) => [r.code as string, r]));
  const choices = sheetChoices(q), brand = q.get('brand') ?? '';
  const rows = codes.flatMap((c) => { const r = byCode.get(c), info = r?.site_info as SiteInfo | undefined; return r && info?.labels ? [labelOf(r.description, info, choices.condition, brand, r.code)] : []; });
  if (!rows.length) return new NextResponse(tx('These stock codes have no label number yet. Fetch the full codes first.'), { status: 404 });
  const note = rows.length < codes.length ? tx('{n} without a label number were left out.', { n: codes.length - rows.length }) : '';
  const keep: [string, string][] = [['codes', codes.join(',')], ...(brand ? [['brand', brand] as [string, string]] : [])];
  return new NextResponse(labelSheet(rows, { ...choices, keep, lang: uiLang(), note }), { headers: { 'content-type': 'text/html; charset=utf-8' } });
}
