import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import { todayIst } from '@/lib/day';
import { fmtDay } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { tx } from '@/lib/tx';

/** The letter of credit behind an order (0162): the days the supplier has to keep, for everybody who follows the order; a link to open one for those who may. */
export default async function CreditLetter({ supabase, po, asked }: { supabase: SupabaseClient; po: { id: string; status: string; currency: string | null }; asked: boolean }) {
  const { data } = await supabase.rpc('fn_letter_of', { p_po: po.id }), list = (data ?? []) as { id: string; number: string | null; bank: string; status: string; ship_by: string | null; present_days: number; may_open: boolean }[], today = todayIst();
  if (!list.length) return po.status === 'approved' && (asked || (po.currency ?? 'TRY') !== 'TRY') && (await loadRights(supabase, 'financing')).has('financing.letters.change')
    ? <p className="mt-2 border-t border-border/60 pt-2 text-[13px]"><Link href={`/app/financing/letters?new=1&po=${po.id}`} className="text-gold hover:underline">{tx('Open a letter of credit')}</Link></p> : null;
  return (
    <ul className="mt-2 divide-y divide-border/60 border-t border-border/60 text-[13px]">{list.map((c) => { const name = [tx('Letter of credit'), c.number, c.bank].filter(Boolean).join(' · '), late = !!c.ship_by && c.ship_by < today; return (
      <li key={c.id} className="py-2">{c.may_open ? <Link href={`/app/financing/letters?id=${c.id}`} className="font-medium hover:text-gold">{name}</Link> : <b className="font-medium">{name}</b>}
        <span className={`block text-[12px] ${late ? 'text-danger' : 'text-muted'}`}>{c.status === 'asked' ? tx('asked of the bank, not open yet') : c.ship_by ? tx('goods have to leave by {d}, documents reach the bank within {n} days after that', { d: fmtDay(c.ship_by), n: c.present_days }) : tx('documents reach the bank within {n} days after the shipment', { n: c.present_days })}</span></li>); })}</ul>);
}
