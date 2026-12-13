import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

// "Browse without an account": anonymous sign-in. The database makes every anonymous sign-in a read-only visitor (0070).
export async function GET(request: Request) {
  const { origin, searchParams } = new URL(request.url);
  const { error } = await createClient().auth.signInAnonymously({ options: { captchaToken: searchParams.get('t') ?? undefined } });
  return NextResponse.redirect(error ? `${origin}/?giris=ziyaretci-kapali` : `${origin}/app`);
}
