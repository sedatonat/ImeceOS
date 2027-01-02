import { rateFn } from '@/lib/cost';
import type { BidLine, BidVendor, Quote } from '@/lib/procurement';
import { loadVendors } from '@/lib/procurement-server';
import { canScore } from '@/lib/coi';
import { requireActive } from '@/lib/session';
import CoiBox from '../../rfq/[id]/CoiBox';
import QuoteComparison, { type RfqOption } from './QuoteComparison';

/** One RFQ at a time: items in rows, bidders in columns, all prices in USD. */
export default async function Page(props: { searchParams: Promise<{ rfq?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const cols = 'id, number, title, status, due_date, project_id';
  const [{ data: open }, { data: past }, { data: projects }] = await Promise.all([
    supabase.from('rfq_r').select(cols).eq('status', 'open').order('due_date').limit(150),
    supabase.from('rfq_r').select(cols).eq('status', 'awarded').order('created_at', { ascending: false }).limit(20),
    supabase.from('projects').select('id, job_no, name'),
  ]);
  const all = [...(open ?? []), ...(past ?? [])];
  const { data: quoted } = all.length ? await supabase.from('rfq_vendors_r').select('rfq_id').eq('status', 'quoted').in('rfq_id', all.map((r) => r.id)) : { data: [] };
  const count = new Map<string, number>();
  for (const q of quoted ?? []) count.set(q.rfq_id, (count.get(q.rfq_id) ?? 0) + 1);
  const options: RfqOption[] = all.filter((r) => count.has(r.id)).map((r) => {
    const p = projects?.find((x) => x.id === r.project_id);
    return { id: r.id, number: r.number, title: r.title, open: r.status === 'open', due: r.due_date, project: p ? p.name : '', bids: count.get(r.id)! };
  });
  const cur = options.find((o) => o.id === searchParams.rfq) ?? options.find((o) => o.bids > 1) ?? options[0];
  if (!cur) return <QuoteComparison options={[]} />;

  const [{ data: sealed }, { data: bidders }, { data: lines }, { data: quotes }, { data: orders }, { data: coiRequired }, { data: coi }, rate, record, { data: won }] = await Promise.all([
    supabase.rpc('rfq_is_sealed', { p_rfq: cur.id }),
    supabase.from('rfq_vendors_r').select('vendor_id, currency, tech_result, payment_terms, vendors(name)').eq('rfq_id', cur.id).eq('status', 'quoted'),
    supabase.from('rfq_lines').select('id, item_no, description, qty, unit, required_date, mr_line_id').eq('rfq_id', cur.id).order('item_no'),
    supabase.from('rfq_quotes').select('rfq_line_id, vendor_id, unit_price, currency, lead_days, compliant, round').eq('rfq_id', cur.id),
    supabase.from('po').select('id').eq('rfq_id', cur.id).not('status', 'in', '(cancelled,declined)').limit(1),
    supabase.rpc('rfq_coi_required', { p_rfq: cur.id }),
    supabase.from('rfq_coi').select('has_conflict, conflict_vendor_ids').eq('rfq_id', cur.id).eq('user_id', user.id).maybeSingle(),
    rateFn(supabase), loadVendors(supabase), supabase.rpc('rfq_auction_won', { p_rfq: cur.id }),
  ]);
  const mrIds = (lines ?? []).map((l) => l.mr_line_id).filter(Boolean), lineIds = (lines ?? []).map((l) => l.id);
  const [{ data: mr }, { data: awards }] = await Promise.all([
    mrIds.length ? supabase.from('mr_lines_r').select('id, est_unit_price, currency, ros_date').in('id', mrIds) : Promise.resolve({ data: [] as any[] }),
    lineIds.length ? supabase.from('rfq_awards').select('rfq_line_id, vendor_id, qty').in('rfq_line_id', lineIds) : Promise.resolve({ data: [] as any[] }),
  ]);
  const usd = rate('USD');
  const inUsd = (v: number | string | null, c: string | null) => { const r = rate(c); return v === null || !r || !usd ? null : (Number(v) * r) / usd; }; // no rate → not compared
  const bidLines: BidLine[] = (lines ?? []).map((l) => { const m = mr?.find((x) => x.id === l.mr_line_id); return { id: l.id, description: l.description, qty: Number(l.qty), unit: l.unit ?? '', est: m ? inUsd(m.est_unit_price, m.currency) : null, need: l.required_date ?? m?.ros_date ?? null }; });
  const vendors: BidVendor[] = (bidders ?? []).map((b: any) => ({ id: b.vendor_id, name: b.vendors?.name ?? '—', tech: b.tech_result ?? 'pending', terms: b.payment_terms, conflict: !canScore(coi, b.vendor_id, !!coiRequired), otif: record?.vendors.find((v) => v.id === b.vendor_id)?.otif ?? null }));
  const bidQuotes: Quote[] = (quotes ?? []).map((q) => ({ line: q.rfq_line_id, vendor: q.vendor_id, price: inUsd(q.unit_price, q.currency ?? bidders?.find((b) => b.vendor_id === q.vendor_id)?.currency ?? null), lead: q.lead_days, compliant: q.compliant !== false, round: q.round ?? 1 }));
  // This page gives whole items; an item shared by quantity is changed on the RFQ page, or the shares would be lost.
  const decided = (won ?? []) as { rfq_line_id: string; vendor_id: string; number: string; qty: number }[];
  const shared = [...(awards ?? []), ...decided].some((a) => Number(a.qty) < Number(lines?.find((l) => l.id === a.rfq_line_id)?.qty ?? 0));
  return (
    <>
      <QuoteComparison key={cur.id} options={options} rfq={{ ...cur, sealed: !!sealed, ordered: !!orders?.length, shared, undeclared: !!coiRequired && !coi, auction: decided[0]?.number ?? null, awarded: Object.fromEntries([...(awards ?? []), ...decided].map((a) => [a.rfq_line_id, a.vendor_id])) }} lines={bidLines} vendors={vendors} quotes={bidQuotes} />
      {!sealed && !orders?.length && <CoiBox supabase={supabase} rfqId={cur.id} userId={user.id} bidders={vendors.map((v) => ({ vendor_id: v.id, name: v.name }))} />}
    </>
  );
}
