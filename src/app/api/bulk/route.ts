import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { bulkRecords } from '@/lib/bulk-server';
import { sheetRows, targetOf } from '@/lib/bulk';
import { xlsx } from '@/lib/xlsx';
import { tx } from '@/lib/tx';

/** The current records of a list as an Excel file that can be changed and uploaded again. */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse(tx('No session'), { status: 401 });
  const key = req.nextUrl.searchParams.get('list') ?? '', t = targetOf(key), project = req.nextUrl.searchParams.get('project') ?? '';
  if (!t) return new NextResponse(tx('No such table.'), { status: 404 });
  const { data: org } = await supabase.rpc('current_org');
  const { data: may } = await supabase.rpc('bulk_allowed', { p_org: org, p_target: key });
  if (!may) return new NextResponse(tx('You do not have permission for this action.'), { status: 403 });
  const rows = sheetRows(t, await bulkRecords(supabase, t, { project: /^[0-9a-f-]{36}$/.test(project) ? project : undefined }));
  const widths = [...t.cols.map((c) => (c.type ? 14 : /name|description|address|note|title/.test(c.key) ? 32 : 20)), 6];
  return new NextResponse(new Uint8Array(xlsx(rows, t.title, widths)), { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="ImeceOS-${key}.xlsx"`, 'cache-control': 'no-store' } });
}
