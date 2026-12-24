import type { SupabaseClient } from '@supabase/supabase-js';
import { tx } from './tx';
import { DOC_KINDS } from './vendor-docs';
import type { Alert } from './alerts';

/**
 * Alert center (W3-07): supplier papers that end soon or have ended without a new one (the newest paper of each kind counts, 0159), and
 * NDAs that have expired for vendors invited to an open RFQ that requires one (owner = the RFQ buyer).
 */
export async function vendorDocAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const back = new Date(Date.parse(today + 'T00:00:00Z') - 60 * 864e5).toISOString().slice(0, 10);
  const [{ data: due }, { data: ended }] = await Promise.all([
    s.from('v_vendor_docs_now').select('vendor_id, vendor_name, kind, valid_until').lte('warn_on', today).gte('valid_until', back).in('vendor_status', ['active', 'approved']).order('valid_until').limit(500),
    s.from('v_vendor_docs_now').select('vendor_id').eq('kind', 'nda').lt('valid_until', today).limit(500),
  ]);
  const kind = (k: string) => DOC_KINDS.find((x) => x[0] === k)?.[1] ?? k;
  // Expired NDA of a bidder on an open RFQ that needs one; skipped when another valid NDA still covers that RFQ.
  let ndaRows: Alert['rows'] = [];
  if (ended?.length) {
    const vids = Array.from(new Set(ended.map((d) => d.vendor_id)));
    const [{ data: bids }, { data: valid }] = await Promise.all([
      s.from('rfq_vendors').select('rfq_id, vendor_id, vendors(name), rfq!inner(id, number, status, nda_required, project_id, buyer)').in('vendor_id', vids).eq('rfq.status', 'open').eq('rfq.nda_required', true),
      s.from('vendor_documents').select('vendor_id, scope, project_id, rfq_id, valid_until').eq('kind', 'nda').in('vendor_id', vids).or(`valid_until.is.null,valid_until.gte.${today}`),
    ]);
    const covered = (b: any) => (valid ?? []).some((d: any) => d.vendor_id === b.vendor_id && (d.scope === 'company' || (d.scope === 'project' && d.project_id === b.rfq.project_id) || (d.scope === 'rfq' && d.rfq_id === b.rfq_id)));
    const open = ((bids ?? []) as any[]).filter((b) => !covered(b));
    const buyers = Array.from(new Set(open.map((b) => b.rfq.buyer).filter(Boolean))) as string[];
    const { data: ppl } = buyers.length ? await s.from('profiles').select('id, first_name, last_name, email').in('id', buyers) : { data: [] as any[] };
    const nm = (id?: string | null) => { const p = (ppl ?? []).find((x: any) => x.id === id); return p ? ([p.first_name, p.last_name].filter(Boolean).join(' ') || p.email) : tx('no owner'); };
    ndaRows = open.map((b) => ({ label: b.rfq.number, sub: `${b.vendors?.name ?? ''} · ${nm(b.rfq.buyer)}`, href: `/app/rfq/${b.rfq_id}?sekme=teklifci` }));
  }
  return [
    { key: 'tedarikci-belge', group: tx('Purchasing'), level: 'a', title: tx('Supplier papers that end soon or have ended'), owner: tx('Buyer'), why: tx('Ask the supplier for the new paper; payments and tenders may wait for it.'), rows: (due ?? []).map((d: any) => ({ label: d.vendor_name ?? '—', sub: kind(d.kind), href: `/app/vendors/${d.vendor_id}`, when: d.valid_until })) },
    { key: 'nda-bitti', group: tx('Purchasing'), level: 'r', title: tx('Expired NDA on an open RFQ'), owner: tx('RFQ buyer'), why: tx('The RFQ requires a confidentiality agreement; the bidder\'s NDA has expired.'), rows: ndaRows },
  ];
}
