import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { Profile } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function Closed() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/');
  const { data: p } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle<Profile>();
  if (p?.status === 'active') redirect('/app');
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0d0b08] px-4">
      <div className="card w-full max-w-md p-8 text-center">
        <p className="font-mono text-[18px] tracking-[0.18em] text-gold">ImeceOS</p>
        <h1 className="mt-6 text-xl font-semibold">{p?.status === 'suspended' ? 'Hesabınız askıya alındı' : 'Kayıt başvurunuz onaylanmadı'}</h1>
        {p?.reject_reason && <p className="mt-3 text-sm text-muted">Gerekçe: {p.reject_reason}</p>}
        <p className="mt-3 text-sm text-muted">Bir hata olduğunu düşünüyorsanız yöneticinizle iletişime geçin.</p>
        <form action="/auth/signout" method="post" className="mt-6"><button className="btn-ghost">Çıkış</button></form>
      </div>
    </main>
  );
}
