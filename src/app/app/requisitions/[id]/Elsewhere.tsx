import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { loadNeeds } from '@/lib/supply-gaps-server';
import { tx } from '@/lib/tx';

/** Lines of this requisition that lie unused at another site, with the way to ask for them. */
export default async function Elsewhere({ mr }: { mr: string }) {
  const { supabase } = await requireActive(), needs = await loadNeeds(supabase, mr).catch(() => []);
  if (!needs.length) return null;
  return (
    <section className="card border-gold/50 p-4">
      <p className="text-[14px] font-semibold">{tx('Another site has it')}</p>
      <p className="mt-1 text-[13px]">{tx('{n} lines of this requisition lie at another site that does not need them.', { n: needs.length })}</p>
      <Link href={`/app/wms/surplus?mr=${mr}`} className="btn-ghost mt-3">{tx('See them and ask')}</Link>
    </section>
  );
}
