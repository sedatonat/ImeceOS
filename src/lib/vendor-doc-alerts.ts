import type { SupabaseClient } from '@supabase/supabase-js';
import { tx } from './tx';
import { DOC_KINDS, expiringDocs } from './vendor-docs';
import type { Alert } from './alerts';

/**
 * Alert center (W3-07): vendor documents expiring within 30 days, and NDAs that have expired for vendors invited to an
 * open RFQ that requires one (owner = the RFQ buyer).
 */
export async function vendorDocAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const in30 = new Date(Date.parse(today + 'T00:00:00Z') + 30 * 864e5).toISOString().slice(0, 10);
  const { data: docs } = await s.from('vendor_documents').select('id, vendor_id, kind, scope, project_id, rfq_id, valid_until, vendors(name)').not('valid_until', 'is', null).lte('valid_until', in30).limit(2000);
  const kind = (k: string) => DOC_KINDS.find((x) => x[0] === k)?.[1] ?? k;
  const soon = expiringDocs((docs ?? []) as any[], 30, today).filter((d) => d.valid_until! >= today);
  // Expired NDA of a bidder on an open RFQ that needs one; skipped when another valid NDA still covers that RFQ.
  const expiredNda = ((docs ?? []) as any[]).filter((d) => d.kind === 'nda' && d.valid_until < today);
  let ndaRows: Alert['rows'] = [];
  if (expiredNda.length) {
    const vids = Array.from(new Set(expiredNda.map((d) => d.vendor_id)));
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
    { key: 'tedarikci-belge', group: tx('Purchasing'), level: 'a', title: tx('Vendor document expiring within 30 days'), owner: tx('Buyer'), why: tx('Renew the NDA, certificate or declaration before it expires.'), rows: soon.map((d: any) => ({ label: d.vendors?.name ?? '—', sub: kind(d.kind), href: `/app/vendors/${d.vendor_id}`, when: d.valid_until })) },
    { key: 'nda-bitti', group: tx('Purchasing'), level: 'r', title: tx('Expired NDA on an open RFQ'), owner: tx('RFQ buyer'), why: tx('The RFQ requires a confidentiality agreement; the bidder\'s NDA has expired.'), rows: ndaRows },
  ];
}
