import { NextResponse } from 'next/server';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { CONSENTS } from '@/app/gizlilik/metin';
import { sendMail, mails } from '@/lib/mail';

// Google / Apple dönüşü, e-posta doğrulama ve şifre sıfırlama bağlantıları buraya gelir.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/app';
  if (code) {
    const supabase = createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Yeni kayıt ise admin'e haber ver (Resend tanımlıysa)
      const u = data.user;
      const fresh = !!u && Date.now() - new Date(u.created_at).getTime() < 15 * 60 * 1000;
      // Google / Apple ile kayıt: iki onay kutusu kayıt formunda işaretlenmişti (onay=1). Kayıt sırasında meta veri
      // taşınamadığı için onay burada, sürümüyle yazılır. Hesap henüz onay beklediği için yazma sunucu anahtarıyla yapılır.
      if (fresh && searchParams.get('onay') === '1') {
        const admin = createAdminClient();
        if (admin) await admin.from('core_consents').upsert(CONSENTS.map((c) => ({ user_id: u!.id, kind: c.kind, version: c.version })), { onConflict: 'user_id,kind,version', ignoreDuplicates: true });
      }
      if (u && fresh) {
        const { data: p } = await supabase.from('profiles').select('status').eq('id', u.id).maybeSingle();
        if (p?.status === 'pending') {
          const m = mails.newSignup(u.email ?? '');
          await sendMail(process.env.NOTIFY_EMAIL || '', m.subject, m.html);
        }
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
  }
  return NextResponse.redirect(`${origin}/?hata=giris`);
}
