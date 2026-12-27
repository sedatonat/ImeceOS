import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CircleCheck, CircleX, TriangleAlert } from 'lucide-react';
import { Props } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import type { Print, PState } from '@/lib/design';
import { loadRights } from '@/lib/rights';
import { tx } from '@/lib/tx';
import { takeBack } from '../../../dcc/prints/actions';

/** The page behind the label of a paper copy: may I build from this one? */
export default async function PrintCheck(props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  const { supabase } = await requireActive();
  const { data: id } = await supabase.rpc('dc_print_scan', { p_token: params.token.replace(/[^\w-]/g, '') });
  if (!id) notFound();
  const [{ data }, rights] = await Promise.all([supabase.from('v_dc_prints').select('*').eq('id', id).maybeSingle(), loadRights(supabase, 'dokuman')]);
  if (!data) notFound();
  const p = data as Print, bad = p.state === 'old' || p.state === 'void' || p.state === 'returned', half = p.state === 'not_for_site' || p.state === 'changing';
  const SAY: Record<PState, [string, string]> = {
    ok: [tx('Valid'), tx('This is the revision the site works with.')], changing: [tx('Still valid'), tx('A new revision ({r}) is with the reviewer. Ask before you order or cut.', { r: p.cur_rev ?? '' })],
    old: [tx('Old. Do not build from it'), tx('Rev {b} is valid since {d}. Hand this copy in and take the new one.', { b: p.valid_rev ?? '', d: fmtDay(p.valid_since) })], void: [tx('Withdrawn. Do not build from it'), tx('This document is no longer in use.')],
    not_for_site: [tx('Not released for the site'), tx('This revision is only for information or approval.')], returned: [tx('This copy was handed in'), tx('It was written as returned on {d}. If you still use it, take a new one.', { d: fmtDay(p.returned_on) })],
  };
  const Icon = bad ? CircleX : half ? TriangleAlert : CircleCheck;
  return (
    <div className="mx-auto max-w-lg space-y-4 p-4 sm:p-6">
      <section className={`rounded-xl p-6 text-center text-canvas shadow-lg ${bad ? 'bg-danger' : half ? 'bg-warn' : 'bg-ok'}`}>
        <Icon size={72} className="mx-auto" aria-hidden />
        <h1 className="mt-3 text-[26px] font-semibold leading-tight">{SAY[p.state][0]}</h1>
        <p className="mt-2 text-[15px]">{SAY[p.state][1]}</p>
      </section>
      <Props rows={[[tx('Drawing'), <span key="t">{p.title}<span className="code block text-[12px] text-muted">{p.number}</span></span>], [tx('This copy'), tx('Rev {r}', { r: p.rev })], [tx('Place'), [p.location_name, p.place].filter(Boolean).join(' · ')], [tx('Handed to'), p.holder ?? false], [tx('Handed out on'), fmtDay(p.handed_on)]]} />
      <Link href={`/app/dcc/documents/${p.document_id}`} className={`${bad || half ? 'btn-gold' : 'btn-ghost'} flex w-full justify-center`}>{tx('Open the drawing')}</Link>
      {!p.returned_on && rights.has('dokuman.prints.change') && <form action={takeBack}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="back" value={`/app/site/print/${p.token}`} /><button className="btn-ghost w-full">{tx('This copy was handed in or destroyed')}</button></form>}
    </div>
  );
}
