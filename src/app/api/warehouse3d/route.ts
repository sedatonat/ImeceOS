import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// 3D ambar, harita ve ambar tasarımcısı (masaüstü + mobil tarayıcı).
// Şema sayfası gibi herkese açık klasörde değil; yalnız aktif hesaba verilir.
export async function GET() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse('Giriş gerekli', { status: 401 });
  const { data: p } = await supabase.from('profiles').select('status, role').eq('id', user.id).maybeSingle();
  if (p?.status !== 'active') return new NextResponse('Hesap onaylı değil', { status: 403 });
  let html = await fs.readFile(path.join(process.cwd(), 'private', 'ambar3d.html'), 'utf8');
  // Uygulamaya dönüş bağlantısı (iframe içinde de tam ekranda da çalışır)
  html = html.replace(
    '<div class="sp"></div>',
    '<a class="btn" href="/app/warehouse" target="_top" aria-label="ImeceOS ambar modülüne dön">← Ambar</a><div class="sp"></div>',
  );
  // Tasarımcı yalnız admin'e açık (sayfa rolü buradan okur; varsayılan kilitli, açıldıktan 5 dk sonra yeniden kilitlenir)
  const role = p?.role === 'admin' ? 'admin' : 'user';
  html = html.replace('<head>', `<head><script>window.SOPS_ROLE=${JSON.stringify(role)}</script>`);
  return new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' } });
}
