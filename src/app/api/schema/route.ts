import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { tx } from '@/lib/tx';

// The schema page is not in a public folder; served only to active accounts.
export async function GET() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse(tx('Sign-in required'), { status: 401 });
  const { data: p } = await supabase.from('profiles').select('status').eq('id', user.id).maybeSingle();
  if (p?.status !== 'active') return new NextResponse(tx('Account not approved'), { status: 403 });
  const html = await fs.readFile(path.join(process.cwd(), 'private', 'sema.html'), 'utf8');
  return new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' } });
}
