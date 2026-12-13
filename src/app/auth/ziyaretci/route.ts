import { NextResponse } from 'next/server';
import { createAdminClient, createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

// Tek tıkla ziyaretçi girişi: şifre paylaşılmaz. Sunucu, salt okunur ziyaretçi hesabı için tek kullanımlık
// bir giriş anahtarı üretip hemen kullanır. Hesap veritabanında salt okunur işaretli olmalıdır; değilse giriş yapılmaz.
const VISITOR = 'ziyaretci@imeceos.invalid';

export async function GET(request: Request) {
  const { origin } = new URL(request.url);
  const fail = () => NextResponse.redirect(`${origin}/?giris=ziyaretci-kapali`);
  const admin = createAdminClient();
  if (!admin) return fail();
  const { data: p } = await admin.from('profiles').select('read_only, status').eq('email', VISITOR).maybeSingle();
  if (!p?.read_only || p.status !== 'active') return fail();
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: VISITOR });
  if (error || !data?.properties?.hashed_token) return fail();
  const { error: e2 } = await createClient().auth.verifyOtp({ type: 'magiclink', token_hash: data.properties.hashed_token });
  if (e2) return fail();
  return NextResponse.redirect(`${origin}/app`);
}
