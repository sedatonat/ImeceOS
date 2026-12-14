import type { SupabaseClient } from '@supabase/supabase-js';
import { Pill } from '@/components/ui';
import { fmtDateTime } from '@/lib/format';
import { saveCoi } from '../actions';
import { tx } from '@/lib/tx';

/**
 * Conflict-of-interest declaration of the signed-in user for this RFQ (W3-06, 0092).
 * Required when the company policy or the RFQ setting says so; the database then refuses scores, technical
 * results and awards without it, and for vendors the user declared a conflict with.
 */
export default async function CoiBox({ supabase, rfqId, userId, bidders }: { supabase: SupabaseClient; rfqId: string; userId: string; bidders: { vendor_id: string; name: string }[] }) {
  const [{ data: required }, { data: mine }] = await Promise.all([
    supabase.rpc('rfq_coi_required', { p_rfq: rfqId }),
    supabase.from('rfq_coi').select('*').eq('rfq_id', rfqId).eq('user_id', userId).maybeSingle(),
  ]);
  if (!required && !mine) return null;
  const conflicts = new Set<string>(mine?.conflict_vendor_ids ?? []);
  return (
    <section className={`card m-4 space-y-2 p-4 sm:mx-6 ${!mine && required ? 'border-warn/60' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="kicker flex-1">{tx('Conflict-of-interest declaration')}</p>
        {required && <Pill tone="info">{tx('Declaration required (company policy)')}</Pill>}
        {mine ? <Pill tone={mine.has_conflict ? 'warn' : 'ok'}>{mine.has_conflict ? tx('Conflict declared') : tx('No conflict')} · {fmtDateTime(mine.declared_at)}</Pill> : <Pill tone="warn">{tx('Not declared yet')}</Pill>}
      </div>
      {!mine && required && <p className="text-[12px] text-warn">{tx('Declare before you score, evaluate or award this RFQ.')}</p>}
      <form action={saveCoi} className="space-y-2 text-sm">
        <input type="hidden" name="rfq_id" value={rfqId} />
        <label className="flex items-center gap-2"><input type="radio" name="has_conflict" value="0" defaultChecked={!mine?.has_conflict} />{tx('I have no conflict of interest')}</label>
        <label className="flex items-center gap-2"><input type="radio" name="has_conflict" value="1" defaultChecked={!!mine?.has_conflict} />{tx('I have a conflict of interest with these vendors')}</label>
        <div className="flex flex-wrap gap-3 ps-6">{bidders.map((b) => <label key={b.vendor_id} className="flex items-center gap-1 text-[12px]"><input type="checkbox" name="conflict_vendor_id" value={b.vendor_id} defaultChecked={conflicts.has(b.vendor_id)} />{b.name}</label>)}</div>
        <input name="note" defaultValue={mine?.note ?? ''} placeholder={tx('Note (relationship, shareholding, family …)')} className="input" />
        <button className="btn-ghost">{tx('Save declaration')}</button>
        <p className="text-[11px] text-muted">{tx('A declared conflict is sent to the RFQ buyer. You cannot score, evaluate or award a vendor you declared a conflict with.')}</p>
      </form>
    </section>
  );
}
