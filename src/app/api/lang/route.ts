import { NextResponse, type NextRequest } from 'next/server';
export function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('l');
  const l = q === 'tr' ? 'tr' : 'en';
  const back = req.headers.get('referer') || '/app';
  const res = NextResponse.redirect(new URL(back, req.url)) // the redirect needs a full address;
  res.cookies.set('lang', l, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
  return res;
}
