import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

// "Hesap açmadan gözat": anonim giriş. Veritabanı her anonim girişi salt okunur ziyaretçi yapar (0070).
export async function GET(request: Request) {
  const { origin } = new URL(request.url);
  const { error } = await createClient().auth.signInAnonymously();
  return NextResponse.redirect(error ? `${origin}/?giris=ziyaretci-kapali` : `${origin}/app`);
}
