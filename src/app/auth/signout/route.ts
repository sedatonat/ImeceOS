import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const supabase = createClient();
  await supabase.auth.signOut();
  const to = new URL(request.url).searchParams.get('to') === 'supplier' ? '/supplier' : '/';
  return NextResponse.redirect(new URL(to, request.url), { status: 303 });
}
