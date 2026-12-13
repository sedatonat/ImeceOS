import { NextResponse, type NextRequest } from 'next/server';
// Turns the advanced search form into the ?adv=base64(rules) parameter and sends it back to the grid.
export function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const rules = [] as { c: string; o: string; v: string }[];
  for (let i = 0; i < 6; i++) { const c = sp.get(`r_c${i}`); if (c) rules.push({ c, o: sp.get(`r_o${i}`) || 'cs', v: sp.get(`r_v${i}`) || '' }); }
  const back = new URLSearchParams((sp.get('back') || '?').slice(1));
  if (rules.length) back.set('adv', Buffer.from(JSON.stringify(rules)).toString('base64url')); else back.delete('adv');
  back.set('advop', sp.get('advop') || 'and');
  const ref = req.headers.get('referer');
  const path = ref ? new URL(ref).pathname : '/app';
  return NextResponse.redirect(new URL(`${path}?${back}`, req.url));
}
