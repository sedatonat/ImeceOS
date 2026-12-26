import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { runGrid, gridColumns, cellText } from '@/lib/grid';
import { GRIDS } from '@/lib/grids';
import { findGrid, DESIGN_KEY, designChoice, designParams } from '@/lib/report-defs';
import { xlsx } from '@/lib/xlsx';
import { safeCell } from '@/lib/csv';
import { tx } from '@/lib/tx';

export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse(tx('No session'), { status: 401 });
  const sp = Object.fromEntries(req.nextUrl.searchParams.entries());
  const def = GRIDS[sp.g ?? ''] ?? findGrid(sp.g ?? '');
  if (!def) return new NextResponse(tx('No grid'), { status: 404 });
  const scoped = sp.scope && def.scope ? { ...def, base: { ...(def.base ?? {}), [def.scope]: sp.scope } } : def;
  // The RFQ report designer sends its fields, rules and grouping as form fields.
  const design = sp.g === DESIGN_KEY ? designChoice((k) => req.nextUrl.searchParams.getAll(k)) : null;
  const { rows, error } = await runGrid(supabase, scoped, design ? { ...sp, ...designParams(design) } : sp, true);
  if (error) return new NextResponse(error, { status: 500 });
  // A file holds every column until the reader has picked some; the short first list is only for the screen.
  const cols = design ? design.cols.map((k) => def.columns.find((c) => c.key === k)!) : gridColumns({ ...def, first: undefined }, req.cookies.get(`grid_hide_${def.key}`)?.value).cols;
  if (sp.fmt === 'xlsx') {
    const body = xlsx([cols.map((c) => c.label), ...rows.map((r) => cols.map((c) => (c.type === 'num' && r[c.key] != null ? Number(r[c.key]) : cellText(c, r[c.key]))))], def.title);
    return new NextResponse(new Uint8Array(body), { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="ImeceOS-${def.key}.xlsx"` } });
  }
  const esc = (raw: string) => { const s = safeCell(raw); return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = '﻿' + [cols.map((c) => c.label), ...rows.map((r) => cols.map((c) => (c.type === 'num' && r[c.key] != null ? String(r[c.key]).replace('.', ',') : cellText(c, r[c.key]))))].map((r) => r.map(esc).join(';')).join('\r\n');
  return new NextResponse(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="ImeceOS-${def.key}.csv"` } });
}
