import { NextResponse, type NextRequest } from 'next/server';
import { GRIDS } from '@/lib/grids';
import { findGrid } from '@/lib/report-defs';

// Column chooser: the columns taken away from one list are remembered in a cookie of this browser ('-' = none; no cookie = the list's own first columns).
export function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const def = GRIDS[sp.get('g') ?? ''] ?? findGrid(sp.get('g') ?? '');
  const ref = req.headers.get('referer');
  // A path without a host: behind a proxy the server does not know the address the reader typed.
  const back = ref ? new URL(ref) : null;
  const res = new NextResponse(null, { status: 307, headers: { location: back ? back.pathname.replace(/^\/+/, '/') + back.search : '/app' } });
  if (!def) return res;
  const shown = new Set(sp.getAll('col'));
  const away = sp.get('reset') || (!shown.size && !sp.get('all')) ? '' : (sp.get('all') ? [] : def.columns.filter((c) => !shown.has(c.key)).map((c) => c.key)).join('.') || '-';
  res.cookies.set(`grid_hide_${def.key}`, away, { path: '/', maxAge: away ? 31536000 : 0, sameSite: 'lax' });
  return res;
}
