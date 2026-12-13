import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { tx, uiLang } from '@/lib/tx';
import { warehouse3d } from '@/locales/tr/warehouse3d';

// 3D warehouse, map and warehouse designer (desktop + mobile browser).
// Like the schema page it is not in a public folder; served only to active accounts.
export async function GET() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse(tx('Sign-in required'), { status: 401 });
  const { data: p } = await supabase.from('profiles').select('status, role').eq('id', user.id).maybeSingle();
  if (p?.status !== 'active') return new NextResponse(tx('Account not approved'), { status: 403 });
  let html = await fs.readFile(path.join(process.cwd(), 'private', 'ambar3d.html'), 'utf8');
  // Link back to the app (works both inside an iframe and full screen)
  html = html.replace(
    '<div class="sp"></div>',
    tx('<a class="btn" href="/app/warehouse" target="_top" aria-label="Back to the ImeceOS warehouse module">← Warehouse</a><div class="sp"></div>'),
  );
  // The designer is admin only (the page reads the role from here; locked by default, relocks 5 minutes after unlocking)
  const role = p?.role === 'admin' ? 'admin' : 'user';
  html = html.replace('<head>', `<head><script>window.SOPS_ROLE=${JSON.stringify(role)}</script>`);
  // The page is written in English; for Turkish it gets its own dictionary (a replacer function keeps "$" literal)
  if (uiLang() === 'tr') {
    const dict = JSON.stringify(warehouse3d).replace(/</g, '\\u003c');
    html = html.replace('<html lang="en">', '<html lang="tr">').replace('<head>', () => `<head><script>window.SOPS_I18N=${dict}</script>`);
  }
  return new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' } });
}
