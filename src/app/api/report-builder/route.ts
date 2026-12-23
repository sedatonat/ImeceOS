import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { cellText } from '@/lib/grid';
import { AGGS, byCurrency, groupLabel, readChoice, runList, runSummary, sortRows, sourceOf } from '@/lib/report-builder';
import { todayIst } from '@/lib/supply-chain-server';
import { xlsx } from '@/lib/xlsx';
import { tx } from '@/lib/tx';

/** The report on screen as an Excel file: every record of a list, or every group with its totals. */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse(tx('No session'), { status: 401 });
  const c = readChoice(Object.fromEntries(req.nextUrl.searchParams.entries())), def = sourceOf(c.src), today = todayIst();
  const col = (k: string) => def.columns.find((x) => x.key === k)!;
  let table: (string | number)[][];
  if (c.view === 'list') {
    const { rows, error } = await runList(supabase, c, today, {}, true);
    if (error) return new NextResponse(error, { status: 500 });
    const cols = c.cols.map(col);
    table = [cols.map((x) => x.label), ...rows.map((r) => cols.map((x) => (x.type === 'num' && r[x.key] != null ? Number(r[x.key]) : cellText(x, r[x.key]))))];
  } else {
    const { data, error } = await runSummary(supabase, c, today);
    if (error || !data) return new NextResponse(error ?? tx('No data.'), { status: 500 });
    const cur = byCurrency(c), agg = AGGS.find(([k]) => k === c.agg)![1];
    const nums = (v: Record<string, number | null>) => c.sum.map((k) => (v[k] == null ? '' : Number(v[k])));
    table = [[col(c.by).label, ...(c.split ? [col(c.split).label] : []), tx('Records'), ...c.sum.map((k) => `${col(k).label} (${agg})`), ...(cur ? [tx('Currency')] : [])],
      ...sortRows(c, data.rows).map((r) => [groupLabel(c, c.by, r.g), ...(c.split ? [groupLabel(c, c.split, r.s)] : []), r.n, ...nums(r.v), ...(cur ? [r.cur ?? ''] : [])]),
      ...data.totals.map((t) => [tx('All records'), ...(c.split ? [''] : []), t.n, ...nums(t.v), ...(cur ? [t.cur ?? ''] : [])])];
  }
  return new NextResponse(new Uint8Array(xlsx(table, def.title)), { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="ImeceOS-${c.src.slice(3)}-${today}.xlsx"` } });
}
