import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** Mahal QR'ının kısa adresi: /q/<kod>.
 *  Uygulama yüklüyse iOS Universal Link / Android App Link bu adresi uygulamada açar (/.well-known dosyaları);
 *  yüklü değilse bu sayfa çalışır: okutmayı sayar ve NCR lokasyon sayfasına yönlendirir. Oturum yoksa giriş sonrası buraya döner. */
export async function GET(req: Request, { params }: { params: { token: string } }) {
  const origin = new URL(req.url).origin;
  const token = params.token.replace(/[^\w-]/g, '');
  const s = createClient();
  const { data: l } = await s.from('site_locations').select('id, qr_scans').eq('qr_token', token).maybeSingle();
  if (!l) return NextResponse.redirect(`${origin}/app/site/ncr/scan?hata=${encodeURIComponent('Bu QR geçersiz ya da yenilenmiş. Yeni etiketi okutun veya lokasyonu arayın.')}`);
  await s.from('site_locations').update({ qr_scans: (l.qr_scans ?? 0) + 1, qr_last_scan_at: new Date().toISOString() }).eq('id', l.id);
  return NextResponse.redirect(`${origin}/app/site/ncr/loc/${token}`);
}
