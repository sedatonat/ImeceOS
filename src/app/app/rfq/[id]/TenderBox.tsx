import type { SupabaseClient } from '@supabase/supabase-js';
import { Pill } from '@/components/ui';
import { saveTenderPolicy, addMinDays, removeMinDays } from '../tender-actions';
import { RFQ_TYPE } from '@/lib/grids';
import { fmtMoney } from '@/lib/format';
import { tx } from '@/lib/tx';

/** Minimum bid period for this RFQ and the company tender rules (addenda, open questions, minimum days). All off until switched on. */
export default async function TenderBox({ supabase, rfqId }: { supabase: SupabaseClient; rfqId: string }) {
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: pol }, { data: rows }, { data: bp }, { data: can }] = await Promise.all([
    supabase.from('tender_policy').select('*').maybeSingle(),
    supabase.from('tender_min_days').select('*').order('budget_from').order('days'),
    supabase.from('v_rfq_bid_period').select('*').eq('rfq_id', rfqId).maybeSingle(),
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.tender_policy.change' }),
  ]);
  const canEdit = !!can;
  return (
    <section className="card m-4 space-y-3 p-4 sm:m-6">
      <div className="flex flex-wrap items-center gap-2">
        <p className="kicker flex-1">{tx('Tender rules (company policy)')}</p>
        {bp?.days != null && <Pill tone={bp.is_short ? 'warn' : 'ok'}>{tx('Bid period {a} days', { a: bp.days })}{bp.required_days ? ` · ${tx('minimum {a}', { a: bp.required_days })}` : ''}</Pill>}
      </div>
      {bp?.is_short && <p className="text-[12px] text-warn">{tx('The bid period of this RFQ is shorter than the minimum in the rule below.')}</p>}
      <form action={saveTenderPolicy} className="space-y-1 text-[12px]">
        <input type="hidden" name="rfq_id" value={rfqId} />
        <label className="flex items-center gap-2"><input type="checkbox" name="addendum_ack_required" defaultChecked={!!pol?.addendum_ack_required} disabled={!canEdit} />{tx('Award needs every invited vendor to acknowledge every addendum')}</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="open_questions_block_award" defaultChecked={!!pol?.open_questions_block_award} disabled={!canEdit} />{tx('Award needs every vendor question to be answered')}</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="min_bid_days_on" defaultChecked={!!pol?.min_bid_days_on} disabled={!canEdit} />{tx('Enforce the minimum bid period (closing date at least this many days after issue)')}</label>
        {canEdit && <button className="btn-ghost !py-1 text-[12px]">{tx('Save rules')}</button>}
        <p className="text-[11px] text-muted">{tx('All rules are off until switched on; switching one on does not change orders already placed.')}</p>
      </form>
      <div className="border-t border-border pt-2">
        <p className="kicker">{tx('Minimum bid period')}</p>
        <div className="overflow-x-auto"><table className="tbl mt-1"><thead><tr><th>{tx('RFQ type')}</th><th className="text-end">{tx('Budget from (TRY)')}</th><th className="text-end">{tx('Minimum days')}</th><th /></tr></thead>
          <tbody>{(rows ?? []).map((r: any) => <tr key={r.id}><td>{r.rfq_type ? RFQ_TYPE.find(([k]) => k === r.rfq_type)?.[1] ?? r.rfq_type : tx('All types')}</td><td className="text-end tabular-nums">{fmtMoney(Number(r.budget_from))}</td><td className="text-end tabular-nums">{r.days}</td><td className="text-end">{canEdit && <form action={removeMinDays}><input type="hidden" name="rfq_id" value={rfqId} /><input type="hidden" name="id" value={r.id} /><button className="text-[12px] text-danger">{tx('Remove')}</button></form>}</td></tr>)}</tbody></table></div>
        {!(rows ?? []).length && <p className="text-[12px] text-muted">{tx('No minimum period defined.')}</p>}
        {canEdit && <form action={addMinDays} className="mt-2 grid gap-2 sm:grid-cols-5">
          <input type="hidden" name="rfq_id" value={rfqId} />
          <select name="rfq_type" className="input !py-1"><option value="">{tx('All types')}</option>{RFQ_TYPE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <input name="budget_from" placeholder={tx('Budget from (TRY)')} className="input !py-1" />
          <input name="days" required placeholder={tx('Minimum days')} className="input !py-1" />
          <button className="btn-ghost !py-1 sm:col-span-2 sm:w-32">{tx('+ Rule')}</button>
        </form>}
      </div>
    </section>
  );
}
