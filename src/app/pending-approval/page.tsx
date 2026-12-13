import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { displayName, type Profile } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function Pending() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/');
  const { data: p } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle<Profile>();
  if (p?.status === 'active') redirect('/app');
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0d0b08] px-4">
      <div className="card w-full max-w-md p-8 text-center">
        <p className="font-mono text-[18px] tracking-[0.18em] text-gold">ImeceOS</p>
        <div className="mx-auto my-6 flex h-14 w-14 items-center justify-center rounded-full border border-gold/50 text-2xl text-gold">⏳</div>
        <h1 className="text-xl font-semibold">Hesabınız onay bekliyor</h1>
        <p className="mt-3 text-sm text-muted">
          Merhaba {p ? displayName(p) : user.email}. Kaydınız alındı ve admin’in önüne düştü.
          Onaylandığında {user.email} adresine e-posta gelecek; sonra bu sayfayı yenilemeniz yeterli.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <a href="/pending-approval" className="btn-gold">Yenile</a>
          <form action="/auth/signout" method="post"><button className="btn-ghost">Çıkış</button></form>
        </div>
      </div>
    </main>
  );
}
