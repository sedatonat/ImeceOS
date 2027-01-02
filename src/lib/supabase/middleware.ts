import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { busyPage, whoAsks } from './who';
import { ownPath } from '@/lib/own-path';

// Access rules (board decision K-02):
//   /                → public landing page + sign in / sign up
//   /pending-approval   → user with a session who is not approved yet
//   /app/**, /admin/** → active accounts only; /admin also needs the admin role
//   /supplier/**     → people of a firm, and nothing else for them; the pages themselves ask for the sign-in
// No guest access without an account.
const PUBLIC = ['/', '/t', '/auth', '/supplier', '/privacy', '/pending-approval', '/account-closed', '/api/lang', '/api/i18n', '/manifest.webmanifest', '/.well-known', '/api/cron', '/api/tracking/position', '/api/lojistik/konum', '/sw.js', '/api/inbound', '/robots.txt', '/sitemap.xml', '/google8e0c27c7d52a39cd.html'];

/**
 * "?lang=tr|en" in a link picks the language, so a shared link carries its language (and preview image).
 * Signed-out Turkish visitors are sent to "?lang=tr" on the public pages: the address they copy is the Turkish one.
 */
export async function updateSession(request: NextRequest) {
  const q = request.nextUrl.searchParams.get('lang');
  const picked = q === 'tr' || q === 'en' ? q : null;
  if (picked) request.cookies.set('lang', picked); // before the page renders
  const response = await session(request, picked);
  if (picked) response.cookies.set('lang', picked, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
  return response;
}

async function session(request: NextRequest, picked: string | null) {
  // Page view counter: open to everyone, including read-only visitors; the route decides what to count.
  if (request.nextUrl.pathname === '/api/visit') return NextResponse.next({ request });
  request.headers.set('x-pathname', request.nextUrl.pathname); // for the permission guard (app layout)
  let response = NextResponse.next({ request });
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return response;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(list: { name: string; value: string; options?: any }[]) {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const path = request.nextUrl.pathname;
  const { user, busy } = await whoAsks(supabase);
  const isPublic = PUBLIC.some((p) => (p === '/' ? path === '/' : path === p || path.startsWith(p + '/')));
  const redirect = (to: string, next?: string) => {
    const url = request.nextUrl.clone();
    url.pathname = to;
    url.search = next ? `?next=${encodeURIComponent(next)}` : '';
    return NextResponse.redirect(url);
  };
  // Page to return to after sign in (e.g. a QR scanned on site → /q/<code>)
  const safeBack = ownPath(request.nextUrl.searchParams.get('next'));

  if (!user && !picked && request.method === 'GET' && (path === '/' || path === '/privacy') && request.cookies.get('lang')?.value === 'tr') {
    const url = request.nextUrl.clone();
    url.searchParams.set('lang', 'tr');
    return NextResponse.redirect(url);
  }

  const tr = (request.cookies.get('lang')?.value ?? '') === 'tr';
  if (busy && !isPublic) return busyPage(tr); // not "signed out": the page is refused, the sign-in stays
  if (!user) return isPublic ? response : redirect('/', path.startsWith('/app') || path.startsWith('/q/') || path === '/phone' ? path + request.nextUrl.search : undefined);

  // Signed in: redirect according to profile status
  const own = (columns: string) => supabase.from('profiles').select(columns).eq('id', user.id).maybeSingle<{ status: string; role: string; read_only: boolean; kind?: string }>();
  let { data: profile, error } = await own('status, role, read_only, kind');
  if (error?.code === '42703') ({ data: profile, error } = await own('status, role, read_only')); // a release goes live a little before its migration
  if (error) return isPublic ? response : busyPage(tr); // an unanswered question is not "waiting for approval"
  const status = profile?.status ?? 'pending', firmPages = path === '/supplier' || path.startsWith('/supplier/');

  // A person of a firm is no member of the company: the pages of the firm, the sign-in and the privacy notice, and no other address.
  if (profile?.kind === 'supplier') return firmPages || ['/auth', '/privacy', '/api/lang', '/api/i18n', '/manifest.webmanifest', '/sw.js'].some((p) => path === p || path.startsWith(p + '/')) ? response : redirect('/supplier');
  // An address nobody has approved may belong to a firm: the page finds out (sp_claim).
  if (status === 'pending' && firmPages) return response;

  if (status === 'pending') return path === '/pending-approval' || path.startsWith('/auth') ? response : redirect('/pending-approval');
  if (status === 'rejected' || status === 'suspended')
    return path === '/account-closed' || path.startsWith('/auth') ? response : redirect('/account-closed');

  // Read-only (visitor) account: viewing only. Server actions are stopped here too.
  if (profile?.read_only && !['GET', 'HEAD', 'OPTIONS'].includes(request.method) && path !== '/auth/signout')
    // Text kept inline: importing tx here pulls every dictionary into the edge bundle.
    return new NextResponse(request.cookies.get('lang')?.value === 'tr' ? 'Bu hesap salt okunur; veri eklenemez.' : 'This account is read-only; data cannot be added.', { status: 403 });

  // Active
  if (path === '/' && safeBack) return NextResponse.redirect(new URL(safeBack, request.url));
  if (path === '/' || path === '/pending-approval' || path === '/account-closed') return redirect('/app');
  if (path.startsWith('/admin') && profile?.role !== 'admin') return redirect('/app');
  return response;
}
