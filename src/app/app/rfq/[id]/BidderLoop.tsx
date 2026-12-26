import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import type { SupabaseClient } from '@supabase/supabase-js';
import Link from 'next/link';
import { Pill } from '@/components/ui';
import { fmtDateTime } from '@/lib/format';
import { saveNoBid, createFollowups } from '../tender-actions';
import { tx } from '@/lib/tx';

const REASONS = ['no_capacity', 'no_product', 'short_time', 'not_interested', 'no_response', 'other'];
const reason = (k: string) => ({ no_capacity: tx('No capacity'), no_product: tx('Does not supply this item'), short_time: tx('Time too short'), not_interested: tx('Not interested'), no_response: tx('No response after calls'), other: tx('Other') } as Record<string, string>)[k] ?? k;

/** M119: invited vendors without a quote (reason + follow-up), suggested vendors that were not invited, vendors without a category. */
export default async function BidderLoop({ supabase, rfqId, open, hasCategory, bidders }: { supabase: SupabaseClient; rfqId: string; open: boolean; hasCategory: boolean; bidders: { vendor_id: string; name: string; status: string; no_bid_reason: string | null; no_bid_note: string | null; followed_up_at: string | null }[] }) {
  const may = await canWrite(supabase, ['rfq_vendors']);
  const [{ data: miss }, { count: noCat }] = await Promise.all([
    supabase.from('v_rfq_uninvited_suggestions').select('vendor_id, name, is_new').eq('rfq_id', rfqId).order('is_new', { ascending: false }).order('name').limit(200),
    supabase.from('v_vendors_no_category').select('vendor_id', { count: 'exact', head: true }),
  ]);
  const waiting = bidders.filter((b) => b.status === 'invited');
  const newOnes = (miss ?? []).filter((m: any) => m.is_new);
  return (
    <div className="grid gap-4 px-4 pb-4 sm:px-6 lg:grid-cols-2">
      <section className="card space-y-2 p-4">
        <div className="flex items-center gap-2"><p className="kicker flex-1">{tx('Invited, not quoted')}</p>
          {open && waiting.length > 0 && <form action={createFollowups}><input type="hidden" name="rfq_id" value={rfqId} /><input type="hidden" name="days" value="2" /><button className="btn-ghost !py-1 text-[12px]">{tx('Create call tasks (closing within 2 days)')}</button></form>}</div>
        {waiting.map((b) => (
          <May key={b.vendor_id} write={may('rfq_vendors')}><form key={b.vendor_id} action={saveNoBid} className="grid items-center gap-2 rounded-lg border border-border/60 p-2 sm:grid-cols-6">
            <input type="hidden" name="rfq_id" value={rfqId} /><input type="hidden" name="vendor_id" value={b.vendor_id} />
            <span className="sm:col-span-2">{b.name}{b.followed_up_at && <span className="ms-2"><Pill tone="ok">{tx('Called {a}', { a: fmtDateTime(b.followed_up_at) })}</Pill></span>}</span>
            <select name="no_bid_reason" defaultValue={b.no_bid_reason ?? ''} className="input !py-1 sm:col-span-2"><option value="">{tx('No reason recorded')}</option>{REASONS.map((k) => <option key={k} value={k}>{reason(k)}</option>)}</select>
            <input name="no_bid_note" defaultValue={b.no_bid_note ?? ''} placeholder={tx('Note')} className="input !py-1 sm:col-span-2" />
            <label className="flex items-center gap-1 text-[12px] sm:col-span-4"><input type="checkbox" name="called" />{tx('Called the vendor')}</label>
            <button className="btn-ghost !py-1 sm:col-span-2">{tx('Save')}</button>
          </form></May>))}
        {!waiting.length && <p className="text-[12px] text-muted">{tx('Every invited vendor has quoted or is inactive.')}</p>}
        {bidders.filter((b) => b.status === 'declined' && b.no_bid_reason).map((b) => <p key={b.vendor_id} className="text-[12px] text-muted">{b.name} · {reason(b.no_bid_reason!)}</p>)}
      </section>
      <section className="card space-y-2 p-4">
        <p className="kicker">{tx('Suggested, not invited')}</p>
        {!hasCategory && <p className="text-[12px] text-muted">{tx('Set the RFQ category on the Main tab so vendors can be suggested.')}</p>}
        {hasCategory && (miss ?? []).length > 0 && <p className="rounded-lg border border-warn/50 px-3 py-2 text-[12px] text-warn">{tx('{a} active vendors in this category were not invited ({b} added in the last 90 days).', { a: (miss ?? []).length, b: newOnes.length })}</p>}
        {hasCategory && !(miss ?? []).length && <p className="text-[12px] text-muted">{tx('Every vendor suggested for this category has been invited.')}</p>}
        <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">{(miss ?? []).slice(0, 30).map((m: any) => <li key={m.vendor_id}>{m.name} {m.is_new && <Pill tone="info">{tx('new')}</Pill>}</li>)}</ul>
        <p className="border-t border-border pt-2 text-[12px] text-muted">{tx('{a} active vendors have no category code, so they are never suggested.', { a: noCat ?? 0 })} <Link href="/app/vendors?c=none" className="text-gold hover:underline">{tx('Show them')}</Link></p>
      </section>
    </div>
  );
}
