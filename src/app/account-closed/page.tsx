import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { Profile } from '@/lib/session';
import { tx } from '@/lib/tx';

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
        <p className="font-mono text-[18px] tracking-[0.18em] text-gold">İmeceOS</p>
        <h1 className="mt-6 text-xl font-semibold">{p?.status === 'suspended' ? tx('Your account has been suspended') : tx('Your sign-up request was not approved')}</h1>
        {p?.reject_reason && <p className="mt-3 text-sm text-muted">{tx('Reason: {reject_reason}', { reject_reason: p.reject_reason })}</p>}
        <p className="mt-3 text-sm text-muted">{tx('If you think this is a mistake, contact your administrator.')}</p>
        <form action="/auth/signout" method="post" className="mt-6"><button className="btn-ghost">{tx('Sign out')}</button></form>
      </div>
    </main>
  );
}
