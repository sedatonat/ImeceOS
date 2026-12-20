import { NextResponse, type NextRequest } from 'next/server';
import { GRIDS } from '@/lib/grids';
import { findGrid } from '@/lib/report-defs';

// Column chooser: the hidden columns of one list are remembered in a cookie of this browser.
export function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const def = GRIDS[sp.get('g') ?? ''] ?? findGrid(sp.get('g') ?? '');
  const ref = req.headers.get('referer');
  const res = NextResponse.redirect(new URL(ref ? new URL(ref).pathname + new URL(ref).search : '/app', req.url));
  if (!def) return res;
  const shown = new Set(sp.getAll('col'));
  const hidden = sp.get('reset') || !shown.size ? [] : def.columns.filter((c) => !shown.has(c.key)).map((c) => c.key);
  res.cookies.set(`grid_hide_${def.key}`, hidden.join('.'), { path: '/', maxAge: hidden.length ? 31536000 : 0, sameSite: 'lax' });
  return res;
}
