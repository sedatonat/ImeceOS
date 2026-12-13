import { NextResponse, type NextRequest } from 'next/server';
export function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('l');
  const l = q === 'tr' ? 'tr' : 'en';
  const back = req.headers.get('referer') || '/app';
  const url = new URL(back, req.url); // the redirect needs a full address
  url.searchParams.delete('lang'); // otherwise the old link would override the new choice
  const res = NextResponse.redirect(url);
  res.cookies.set('lang', l, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
  return res;
}
