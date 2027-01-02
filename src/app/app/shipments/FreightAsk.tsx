import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import DateField from '@/components/DateField';
import { Field, Pill, Section, StatusPill } from '@/components/ui';
import { auctionHref, auctionState } from '@/lib/auction-links';
import { loadAuctions } from '@/lib/auction-links-server';
import { dayIst, todayIst } from '@/lib/day';
import { fmtDay } from '@/lib/format';
import { RFQ_STATUS } from '@/lib/grids';
import { tx } from '@/lib/tx';
import { askFreight } from './actions';

/** The price of a transport is asked with an RFQ like any other price, and can go on as an auction. For one voyage or one shipment. */
export default async function FreightAsk({ supabase, voyage, shipment, title, n }: { supabase: SupabaseClient; voyage?: string; shipment?: string; title: string; /** shipments the request would hold */ n: number }) {
  const { data: org } = await supabase.rpc('current_org'), [{ data: list }, { data: may }] = await Promise.all([
    supabase.from('rfq').select('id, number, title, status, due_date').eq(voyage ? 'voyage_id' : 'shipment_id', (voyage ?? shipment)!).order('created_at', { ascending: false }).order('id'), supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.rfq.create' }),
  ]);
  const asked = list ?? [], held = new Map((asked.length ? await loadAuctions(supabase, 3650, { rfqs: asked.map((r) => r.id) }) : []).filter((a) => a.phase !== 'cancelled').map((a) => [a.rfq_id, a])), today = todayIst(), fresh = !!may && n > 0 && !asked.some((r) => r.status === 'open');
  if (!asked.length && !fresh) return null;
  return (
    <Section title={tx('Price of the transport')} sub={tx('Carriers are asked with an RFQ. If several answer, it can go on as an auction.')}>
      {asked.length > 0 && <ul className="mb-3 divide-y divide-border/70 text-[13px]">{asked.map((r) => { const a = held.get(r.id), s = a && auctionState(a, today); return (
        <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"><Link href={`/app/rfq/${r.id}`} className="code text-gold hover:underline">{r.number}</Link><span className="min-w-0 flex-1 truncate">{r.title}</span>{r.status === 'open' && r.due_date && <span className="text-[12px] text-muted">{tx('offers until {d}', { d: fmtDay(r.due_date) })}</span>}<StatusPill s={r.status} label={RFQ_STATUS.find(([k]) => k === r.status)?.[1]} />{a && s && <Link href={auctionHref(a)}><Pill tone={s.tone}>{s.text}</Pill></Link>}</li>); })}</ul>}
      {fresh && <form action={askFreight} className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_170px_auto]">
        <input type="hidden" name="voyage_id" value={voyage ?? ''} /><input type="hidden" name="shipment_id" value={shipment ?? ''} />
        <Field label={tx('Title')} required><input name="title" required maxLength={200} defaultValue={title} className="input" /></Field><Field label={tx('Offers until')}><DateField name="due" min={today} defaultValue={dayIst(5)} /></Field><button className="btn-ghost">{tx('Ask for a price')}</button>
        <p className="text-[12px] text-muted sm:col-span-full">{tx('The request holds {n} shipments with their weight and volume.', { n })}</p>
      </form>}
    </Section>
  );
}
