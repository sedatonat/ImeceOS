import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { runGrid, cellText } from '@/lib/grid';
import { GRIDS } from '@/lib/grids';
import { safeCell } from '@/lib/csv';

export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse('Oturum yok', { status: 401 });
  const sp = Object.fromEntries(req.nextUrl.searchParams.entries());
  const def = GRIDS[sp.g ?? ''];
  if (!def) return new NextResponse('Izgara yok', { status: 404 });
  const scoped = sp.scope && def.scope ? { ...def, base: { ...(def.base ?? {}), [def.scope]: sp.scope } } : def;
  const { rows } = await runGrid(supabase, scoped, sp, true);
  const cols = def.columns;
  const esc = (raw: string) => { const s = safeCell(raw); return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = '﻿' + [cols.map((c) => c.label), ...rows.map((r) => cols.map((c) => (c.type === 'num' && r[c.key] != null ? String(r[c.key]).replace('.', ',') : cellText(c, r[c.key]))))].map((r) => r.map(esc).join(';')).join('\r\n');
  return new NextResponse(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="ImeceOS-${def.key}.csv"` } });
}
