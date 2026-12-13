import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { REPORTS } from '@/lib/reports';
import { safeCell } from '@/lib/csv';
import { tx } from '@/lib/tx';

export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse(tx('No session'), { status: 401 });
  const rep = REPORTS.find((r) => r.key === req.nextUrl.searchParams.get('r'));
  if (!rep) return new NextResponse(tx('No report'), { status: 404 });
  const { cols, rows } = await rep.run(supabase);
  const esc = (v: any) => {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'number' ? String(v).replace('.', ',') : safeCell(String(v));
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = '﻿' + [cols, ...rows].map((r) => r.map(esc).join(';')).join('\r\n');
  return new NextResponse(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="ImeceOS-${rep.key}.csv"` } });
}
