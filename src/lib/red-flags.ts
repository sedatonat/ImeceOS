import { fmtMoney } from './format';
import type { SupabaseClient } from '@supabase/supabase-js';
import { unackedPoRows } from './control-alerts';
import { vendorDocAlerts } from './vendor-doc-alerts';
import { milestoneRows } from './control-alerts';
import { chronicGroups, chronicRule } from './ncr-ageing';
import { tx } from './tx';
import { todayIst } from './day';

/** Red-flag board (c02_1): procurement irregularity flags already computed elsewhere, plus the database flags of 0098. */
export type FlagRow = { label: string; sub?: string; href: string; when?: string | null };
export type Flag = { key: string; title: string; why: string; level: 'r' | 'a'; owner: string; rows: FlagRow[]; error?: boolean };

async function safe<T>(f: () => Promise<T>, fb: T): Promise<{ v: T; error: boolean }> { try { return { v: await f(), error: false }; } catch { return { v: fb, error: true }; } }
const short = (d: string) => d.slice(0, 10);

/** Text of a database flag detail in the user's language. The database writes English. */
export function flagDetail(detail: string): string {
  let m = /^Shares a bank account with (\d+) other vendor\(s\)$/.exec(detail); if (m) return tx('Shares a bank account with {n} other vendor(s)', { n: m[1] });
  m = /^(\d+) invoices in whole thousands in the last 12 months$/.exec(detail); if (m) return tx('{n} invoices in whole thousands in the last 12 months', { n: m[1] });
  m = /^First paid invoice (-?\d+) day\(s\) after the vendor was created$/.exec(detail); if (m) return tx('First paid invoice {n} day(s) after the vendor was created', { n: m[1] });
  if (detail === 'Approved by its own originator') return tx('Approved by its own originator');
  return detail;
}

export async function redFlagBoard(s: SupabaseClient, today = todayIst()): Promise<Flag[]> {
  const since90 = new Date(Date.parse(today + 'T00:00:00Z') - 90 * 864e5).toISOString().slice(0, 10);
  const rule = await chronicRule(s);
  const [split, dev, noDev, db, unack, mil, docs, chronic] = await Promise.all([
    safe<FlagRow[]>(async () => {
      const { data, error } = await s.from('v_po_split_suspects').select('po_id, vendor_id, orders_in_window, total_in_window, currency, split_window_days').limit(2000);
      if (error) throw error;
      const ids = Array.from(new Set((data ?? []).map((x: any) => x.po_id)));
      const nums = new Map<string, any>();
      for (let i = 0; i < ids.length; i += 150) { const { data: p } = await s.from('po').select('id, number, title, created_at, vendors(name)').in('id', ids.slice(i, i + 150)); for (const x of (p ?? []) as any[]) nums.set(x.id, x); }
      return ((data ?? []) as any[]).map((x) => { const p = nums.get(x.po_id); return { label: p?.number ?? '—', sub: `${p?.vendors?.name ?? ''} · ${tx('{a} orders within the window, together {b} {c}', { a: x.orders_in_window, b: fmtMoney(x.total_in_window), c: x.currency })}`, href: `/app/orders/${x.po_id}`, when: p?.created_at ? short(p.created_at) : null }; });
    }, []),
    safe<FlagRow[]>(async () => {
      const { data, error } = await s.from('proc_deviations').select('id, po_id, deviation_type, created_at, po(number, title)').eq('status', 'pending').limit(500);
      if (error) throw error;
      return ((data ?? []) as any[]).map((d) => ({ label: d.po?.number ?? '—', sub: `${d.deviation_type} · ${d.po?.title ?? ''}`, href: '/app/orders/deviations', when: short(d.created_at) }));
    }, []),
    safe<FlagRow[]>(async () => {
      // Sole-source or own-initiative orders approved in the last 90 days without an approved deviation.
      const { data, error } = await s.from('po').select('id, number, title, bidding_type, created_at, vendors(name)').in('bidding_type', ['sole_source', 'own_initiative']).in('status', ['approved', 'closed']).gte('created_at', since90).limit(2000);
      if (error) throw error;
      const ids = ((data ?? []) as any[]).map((p) => p.id);
      const ok = new Set<string>();
      for (let i = 0; i < ids.length; i += 150) { const { data: d } = await s.from('proc_deviations').select('po_id').eq('status', 'approved').in('po_id', ids.slice(i, i + 150)); for (const x of (d ?? []) as any[]) ok.add(x.po_id); }
      return ((data ?? []) as any[]).filter((p) => !ok.has(p.id)).map((p) => ({ label: p.number, sub: `${p.vendors?.name ?? ''} · ${p.bidding_type}`, href: `/app/orders/${p.id}`, when: short(p.created_at) }));
    }, []),
    safe(async () => {
      const { data: org } = await s.rpc('current_org');
      const { data, error } = await s.rpc('red_flags', { p_org: org }, { get: true });
      if (error) throw error;
      return (data ?? []) as any[];
    }, [] as any[]),
    safe(() => unackedPoRows(s, today), [] as FlagRow[]),
    safe(() => milestoneRows(s, today), [] as FlagRow[]),
    safe(() => vendorDocAlerts(s, today), [] as any[]),
    safe<FlagRow[]>(() => chronicGroups(s, today, rule), []),
  ]);
  const dbRows = (f: string): FlagRow[] => db.v.filter((x: any) => x.flag === f).map((x: any) => ({ label: x.label, sub: flagDetail(x.detail), href: x.ref_type === 'po' ? `/app/orders/${x.ref_id}` : `/app/vendors/${x.ref_id}`, when: x.flag_date }));
  const doc = (k: string): FlagRow[] => (docs.v.find((a: any) => a.key === k)?.rows ?? []) as FlagRow[];
  return [
    { key: 'split', title: tx('Possible split orders'), why: tx('Several small orders to one vendor and commodity within the window, together above the quote threshold.'), level: 'r', owner: tx('Procurement manager'), rows: split.v, error: split.error },
    { key: 'no-deviation', title: tx('Sole-source order without an approved deviation'), why: tx('Approved in the last 90 days with no competition and no approved procedure deviation.'), level: 'r', owner: tx('Procurement manager'), rows: noDev.v, error: noDev.error },
    { key: 'dev-pending', title: tx('Deviation waiting for a decision'), why: tx('A procedure deviation was requested and nobody has decided yet.'), level: 'a', owner: tx('Deviation approver'), rows: dev.v, error: dev.error },
    { key: 'self-approved', title: tx('Order approved by its own originator'), why: tx('The person who raised the order also approved it (last 90 days).'), level: 'r', owner: tx('Administrator'), rows: dbRows('self_approved_po'), error: db.error },
    { key: 'shared-account', title: tx('Vendors sharing a bank account'), why: tx('Two or more vendors are paid into the same account. The account number is not shown here.'), level: 'r', owner: tx('Finance · administrator'), rows: dbRows('shared_account'), error: db.error },
    { key: 'round-invoices', title: tx('Repeated round-number invoices'), why: tx('Three or more invoices of one vendor in whole thousands within 12 months.'), level: 'a', owner: tx('Finance'), rows: dbRows('round_invoices'), error: db.error },
    { key: 'new-vendor-paid', title: tx('New vendor paid fast'), why: tx('The first invoice was paid within 14 days of creating the vendor.'), level: 'a', owner: tx('Finance'), rows: dbRows('new_vendor_paid_fast'), error: db.error },
    { key: 'unacknowledged', title: tx('Unacknowledged orders'), why: tx('Approved more than 7 days ago and the vendor acknowledgement is not recorded.'), level: 'a', owner: tx('Buyer'), rows: unack.v, error: unack.error },
    { key: 'milestones', title: tx('Late milestones'), why: tx('Expected date passed without an actual date, or the forecast is later than ROS.'), level: 'a', owner: tx('Milestone owner · expeditor'), rows: mil.v, error: mil.error },
    { key: 'chronic', title: tx('Chronic'), why: tx('The same group came back {m} or more times within {d} days.', { m: rule.min_count, d: rule.window_days }), level: 'r', owner: 'QA/QC', rows: chronic.v, error: chronic.error },
    { key: 'docs-expiring', title: tx('Supplier papers that end soon or have ended'), why: tx('Ask the supplier for the new paper; payments and tenders may wait for it.'), level: 'a', owner: tx('Buyer'), rows: doc('tedarikci-belge'), error: docs.error },
    { key: 'nda-expired', title: tx('Expired NDA on an open RFQ'), why: tx('The RFQ requires a confidentiality agreement; the bidder\'s NDA has expired.'), level: 'r', owner: tx('RFQ buyer'), rows: doc('nda-bitti'), error: docs.error },
  ];
}
