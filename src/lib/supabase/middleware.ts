import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// Erişim kuralları (kurul kararı K-02):
//   /                → herkese açık tanıtım + giriş/kayıt
//   /pending-approval   → oturumu olan ama onaylanmamış kullanıcı
//   /app/**, /admin/** → yalnız aktif hesap; /admin ayrıca admin rolü
// Hesapsız (misafir) giriş yok.
const PUBLIC = ['/', '/auth', '/privacy', '/pending-approval', '/account-closed', '/api/lang', '/manifest.webmanifest', '/.well-known', '/api/cron', '/api/tracking/position', '/api/lojistik/konum', '/sw.js', '/api/inbound'];

export async function updateSession(request: NextRequest) {
  request.headers.set('x-pathname', request.nextUrl.pathname); // yetki koruması için (app layout)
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
  const { data: { user } } = await supabase.auth.getUser();
  const isPublic = PUBLIC.some((p) => (p === '/' ? path === '/' : path === p || path.startsWith(p + '/')));
  const redirect = (to: string, next?: string) => {
    const url = request.nextUrl.clone();
    url.pathname = to;
    url.search = next ? `?next=${encodeURIComponent(next)}` : '';
    return NextResponse.redirect(url);
  };
  // Girişten sonra dönülecek sayfa (ör. sahada okutulan QR → /q/<kod>)
  const back = request.nextUrl.searchParams.get('next');
  const safeBack = back && back.startsWith('/') && !back.startsWith('//') ? back : null;

  if (!user) return isPublic ? response : redirect('/', path.startsWith('/app') || path.startsWith('/q/') ? path + request.nextUrl.search : undefined);

  // Oturum var: profil durumuna göre yönlendir
  const { data: profile } = await supabase.from('profiles').select('status, role, read_only').eq('id', user.id).maybeSingle();
  const status = profile?.status ?? 'pending';

  if (status === 'pending') return path === '/pending-approval' || path.startsWith('/auth') ? response : redirect('/pending-approval');
  if (status === 'rejected' || status === 'suspended')
    return path === '/account-closed' || path.startsWith('/auth') ? response : redirect('/account-closed');

  // Salt okunur (ziyaretçi) hesap: yalnız görüntüleme. Sunucu işlemleri de burada durdurulur.
  if (profile?.read_only && !['GET', 'HEAD', 'OPTIONS'].includes(request.method) && path !== '/auth/signout')
    return new NextResponse('Bu hesap salt okunur; veri eklenemez.', { status: 403 });

  // Aktif
  if (path === '/' && safeBack) return NextResponse.redirect(new URL(safeBack, request.url));
  if (path === '/' || path === '/pending-approval' || path === '/account-closed') return redirect('/app');
  if (path.startsWith('/admin') && profile?.role !== 'admin') return redirect('/app');
  return response;
}
