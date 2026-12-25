import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import DateField from '@/components/DateField';
import Settle from '@/components/Settle';
import { Pill } from '@/components/ui';
import { fmtDay, fmtNum } from '@/lib/format';
import { OPEN, opener, standing, type Kind, type Round } from '@/lib/negotiation';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { addRound, removeRound, setHold } from './negotiation-actions';
import DeleteButton from '@/components/DeleteButton';

/** The talks on one change: offers of both sides, hold, agreement per line. Shown inside the PCO and CCO panels. */
export default async function Negotiation({ supabase, kind, id, userId, currency, base }: { supabase: SupabaseClient; kind: Kind; id: string; userId: string; currency: string; base: string }) {
  const pco = kind === 'pco';
  const [head, rounds] = await Promise.all([
    pco ? supabase.from('fin_prime_cos').select('*, fin_prime_co_lines(*)').eq('id', id).maybeSingle() : supabase.from('fin_commitment_cos').select('*, fin_commitment_co_lines(*)').eq('id', id).maybeSingle(),
    supabase.from('fin_co_rounds').select('*').eq(pco ? 'prime_co_id' : 'commitment_co_id', id).order('round_no'),
  ]);
  const err = head.error ?? rounds.error;
  if (err) return <p role="alert" className="mt-4 text-[13px] text-danger">{tx('The talks could not be loaded: {e}', { e: err.message })}</p>;
  const c = head.data as any;
  if (!c) return null;
  const parent = c.split_from ? (await supabase.from(pco ? 'fin_prime_cos' : 'fin_commitment_cos').select('number').eq('id', c.split_from).maybeSingle()).data : null;
  const lines = ((pco ? c.fin_prime_co_lines : c.fin_commitment_co_lines) ?? []).map((l: any) => { const now = Number(pco ? l.revenue_amount : l.amount); return { id: l.id, code: l.wps_code, text: l.description, now, asked: Number(l.asked_amount ?? now), decision: l.decision }; });
  const list = (rounds.data ?? []) as Round[], asked = lines.reduce((a: number, l: any) => a + l.asked, 0), open = OPEN.includes(c.status), today = todayIst();
  const st = standing(kind, asked, c.submitted_at ?? c.created_at, list, today);
  const who = (s: 'us' | 'them') => (s === 'us' ? tx('Our side') : pco ? tx('Client') : tx('Vendor'));
  const agreed = lines.reduce((a: number, l: any) => a + l.now, 0);
  if (!open && !list.length && !c.agreed_at) return null;
  return (
    <section className="mt-6 space-y-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-center gap-2"><h3 className="text-[15px] font-semibold">{tx('Negotiation')}</h3>
        {c.hold_condition && <Pill tone="warn">{tx('On hold')}</Pill>}{c.agreed_at && <Pill tone="ok">{tx('Agreed on {d}', { d: fmtDay(c.agreed_at) })}</Pill>}
        {open && !c.agreed_at && list.length > 0 && <Pill tone={st.turn === 'us' ? 'warn' : 'muted'}>{st.turn === 'us' ? tx('Our answer is due, {n} days', { n: st.waiting }) : tx('Waiting for the other side, {n} days', { n: st.waiting })}</Pill>}
        {open && st.expired && <Pill tone="danger">{tx('The last offer has expired')}</Pill>}
        {parent && <Link href={`${base}&${pco ? 'co' : 'cco'}=${c.split_from}`} scroll={false} className="text-[12px] text-gold hover:underline">{tx('Split from {n}', { n: parent.number })}</Link>}</div>

      <ol className="divide-y divide-border rounded-lg border border-border text-[13px]">
        <li className="flex flex-wrap items-baseline gap-x-3 px-3 py-2"><span className="w-20 text-muted">{tx('Start')}</span><span className="flex-1">{who(opener(kind))}</span><b className="num">{fmtNum(asked, 0)} {currency}</b></li>
        {list.map((r) => (
          <li key={r.id} className="px-3 py-2">
            <p className="flex flex-wrap items-baseline gap-x-3"><span className="w-20 text-muted">{fmtDay(r.offered_on)}</span><span className="flex-1">{who(r.side)}{r.schedule_days !== null && <span className="text-muted"> · {tx('{n} days extra time', { n: r.schedule_days })}</span>}</span><b className="num">{fmtNum(r.amount, 0)} {currency}</b></p>
            {(r.note || r.valid_until || (open && r.created_by === userId)) && <div className="flex flex-wrap items-baseline gap-x-3 text-[12px] text-muted"><span className="min-w-0 flex-1 break-words">{r.note}{r.valid_until && <> {tx('Valid until {d}', { d: fmtDay(r.valid_until) })}</>}</span>{open && r.created_by === userId && <form action={removeRound}><input type="hidden" name="id" value={r.id} /><DeleteButton what={`${fmtDay(r.offered_on)} · ${who(r.side)}`} className="hover:text-danger">{tx('Remove')}</DeleteButton></form>}</div>}
          </li>))}
        {st.gap !== null && !c.agreed_at && <li className="flex justify-between px-3 py-2 font-semibold"><span>{tx('Between the two sides')}</span><span className="num">{fmtNum(st.gap, 0)} {currency}</span></li>}
        {c.agreed_at && <li className="flex justify-between px-3 py-2 font-semibold"><span>{tx('Agreed amount')}</span><span className="num">{fmtNum(agreed, 0)} {currency}</span></li>}
      </ol>

      {open && <>
        <form action={addRound} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
          <label className="text-[12px] text-muted">{tx('Whose offer')}<select key={st.turn} name="side" defaultValue={st.turn} className="input mt-1"><option value="us">{who('us')}</option><option value="them">{who('them')}</option></select></label>
          <label className="text-[12px] text-muted">{tx('Amount')}<input name="amount" required inputMode="decimal" className="input mt-1 text-end" /></label>
          <label className="text-[12px] text-muted">{tx('Date')}<DateField name="offered_on" defaultValue={today} className="input mt-1" /></label>
          <label className="text-[12px] text-muted">{tx('Valid until')}<DateField name="valid_until" className="input mt-1" /></label>
          <label className="text-[12px] text-muted">{tx('Extra time (days)')}<input name="schedule_days" inputMode="numeric" className="input mt-1 text-end" /></label>
          <label className="col-span-2 text-[12px] text-muted sm:col-span-2">{tx('Note')}<input name="note" maxLength={1000} className="input mt-1" /></label>
          <button className="btn-ghost self-end">{tx('Add offer')}</button>
        </form>

        {lines.length > 0 && <details className="rounded-lg border border-border" open={!!c.agreed_at}>
          <summary className="cursor-pointer px-3 py-2 text-[13px] font-semibold">{c.agreed_at ? tx('Change the agreement') : tx('We agreed: record it line by line')}</summary>
          <div className="px-3 pb-3"><p className="mb-2 text-[12px] text-muted">{tx('The agreed amount replaces the asked one; what was asked stays on the line. Lines left for later move to a new draft change.')}</p><Settle key={`${c.agreed_at}`} kind={kind} id={id} rows={lines} currency={currency} /></div>
        </details>}

        {c.hold_condition ? (
          <div className="rounded-lg border border-warn/40 bg-warn/10 p-3 text-[13px]"><p className="font-semibold">{tx('On hold since {d}', { d: fmtDay(c.hold_since) })}</p><p className="break-words">{c.hold_condition}</p>
            {c.hold_until && <p className={c.hold_until < today ? 'text-danger' : 'text-muted'}>{tx('Expected by {d}', { d: fmtDay(c.hold_until) })}</p>}
            <p className="mt-1 text-[12px] text-muted">{tx('The change cannot be approved while it is on hold.')}</p>
            <form action={setHold} className="mt-2"><input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} /><button name="lift" value="1" className="btn-ghost">{tx('Condition met, lift the hold')}</button></form></div>
        ) : <details className="rounded-lg border border-border"><summary className="cursor-pointer px-3 py-2 text-[13px] font-semibold">{tx('Put on hold with a condition')}</summary>
          <form action={setHold} className="flex flex-wrap items-end gap-2 px-3 pb-3"><input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
            <label className="min-w-[200px] flex-1 text-[12px] text-muted">{tx('What has to happen first?')}<input name="hold_condition" required maxLength={500} className="input mt-1" /></label>
            <label className="text-[12px] text-muted">{tx('Expected by')}<DateField name="hold_until" className="input mt-1" /></label><button className="btn-ghost">{tx('Put on hold')}</button></form></details>}
      </>}
    </section>
  );
}
