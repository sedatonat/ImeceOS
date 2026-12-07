import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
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
      if (u && Date.now() - new Date(u.created_at).getTime() < 15 * 60 * 1000) {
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
