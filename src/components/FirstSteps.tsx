import Link from 'next/link';
import { Check, ChevronRight } from 'lucide-react';
import { closeFirstSteps } from '@/app/company/actions';
import type { SupabaseClient } from '@supabase/supabase-js';
import { tx } from '@/lib/tx';

type Done = { name: string; company: boolean; project: boolean; people: boolean; vendor: boolean; mr: boolean; mr_id: string | null; po: boolean; modules: number; one: boolean };
/** What a new company has done already; null when there is nothing to show (0174). */
export const loadFirstSteps = async (supabase: SupabaseClient) => ((await supabase.rpc('core_first_steps')).data ?? null) as Done | null;

/** For the administrator of a new company: what to do first, one line each, ticked by the records themselves. */
export default function FirstSteps({ d, admin }: { d: Done; admin: boolean }) {
  const steps = [
    { done: d.company, href: '/company', title: tx('Write the name of your company'), text: tx('It stands on orders and on printed pages.') },
    { done: d.project, href: '/app/projects', title: tx('Open your first project'), text: tx('A job number and a name are enough.') },
    { done: d.vendor, href: d.vendor ? '/app/vendors' : '/app/vendors/new', title: tx('Add a supplier'), text: tx('The name is enough. You need one for the first order.') },
    { done: d.mr, href: '/app/requisitions/new', title: tx('Write your first requisition'), text: tx('What does the site need? A title and a quantity are enough.') },
    { done: d.po, href: d.mr_id ? `/app/requisitions/${d.mr_id}` : '/app/orders', title: tx('Turn it into an order'), text: tx('Open the requisition and press the order button, then have it approved.') },
    { done: d.people, href: admin ? '/admin/approvals' : '/company/members', title: tx('Invite your colleagues'), text: tx('They sign up with their e-mail; you let them in here.') },
  ];
  const n = steps.filter((s) => s.done).length, next = steps.findIndex((s) => !s.done);
  return (
    <section className="card relief-sm mt-6 p-5" aria-label={tx('First steps')}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-[16px] font-semibold">{next < 0 ? tx('All set. Have a good start!') : tx('First steps')}</h2>
        <span className="text-[12px] tabular-nums text-muted">{tx('{a} of {b} done', { a: n, b: steps.length })}</span>
        <form action={closeFirstSteps}><button className="text-[12px] text-gold hover:underline">{tx('Put this list away')}</button></form>
      </div>
      <div className="track mt-3 h-2 overflow-hidden rounded-full"><span className="block h-full rounded-full bg-gold" style={{ width: `${(n / steps.length) * 100}%` }} /></div>
      <ol className="mt-3 grid gap-1 md:grid-cols-2">
        {steps.map((s, i) => (
          <li key={s.title}>
            <Link href={s.href} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-2 ${i === next ? 'pressed' : ''}`}>
              <span aria-hidden className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold ${s.done ? 'bg-ok/15 text-ok' : i === next ? 'bg-gold text-on-gold' : 'border border-border text-muted'}`}>{s.done ? <Check size={15} /> : i + 1}</span>
              <span className="min-w-0 flex-1"><b className={`block text-[14px] font-medium ${s.done ? 'text-muted' : ''}`}>{s.title}{s.done && <span className="sr-only"> ({tx('Done')})</span>}</b>{!s.done && <span className="block text-[12px] text-muted">{s.text}</span>}</span>
              {!s.done && <ChevronRight size={16} aria-hidden className="shrink-0 text-muted" />}
            </Link>
          </li>))}
      </ol>
      <p className="mt-3 border-t border-border/70 pt-3 text-[13px] text-muted">
        {tx('{n} modules are on.', { n: d.modules })} <Link href="/company/modules" className="text-gold hover:underline">{tx('Change the modules')}</Link>
        <span aria-hidden className="mx-2">·</span>
        {d.one ? tx('One approval is enough.') : tx('Approval goes by role.')} <Link href="/company/approvals" className="text-gold hover:underline">{tx('Change the approvals')}</Link>
      </p>
    </section>
  );
}
