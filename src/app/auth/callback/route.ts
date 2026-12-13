import { NextResponse } from 'next/server';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { CONSENTS } from '@/app/privacy/metin';
import { sendMail, mails } from '@/lib/mail';

// Google / Apple return, e-mail verification and password reset links land here.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/app';
  if (code) {
    const supabase = createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Notify admins about a new sign-up (if Resend is configured)
      const u = data.user;
      const fresh = !!u && Date.now() - new Date(u.created_at).getTime() < 15 * 60 * 1000;
      // Sign-up with Google / Apple: the two consent boxes were ticked on the sign-up form (onay=1). Metadata cannot be
      // carried during sign-up, so consent is written here with its version. The account is still pending, so the server key is used.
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
