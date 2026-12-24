import { L } from './tx';

/** Vendor documents (W3-07). Same validity rule as the database function vendor_valid_doc() (0093). */
export type VendorDoc = { id?: string; vendor_id?: string; kind: string; scope?: string | null; project_id?: string | null; rfq_id?: string | null; signed_on?: string | null; valid_until?: string | null };

export const DOC_KINDS = L<[string, string][]>([
  ['nda', 'Confidentiality agreement (NDA)'], ['code_of_conduct', 'Code of conduct'], ['anti_bribery', 'Anti-bribery declaration'],
  ['iso9001', 'ISO 9001'], ['iso14001', 'ISO 14001'], ['iso45001', 'ISO 45001'], ['ce', 'CE'], ['tse', 'TSE'],
  ['tax_certificate', 'Tax certificate'], ['activity_certificate', 'Activity certificate'], ['financial_statement', 'Financial statements'],
  ['insurance', 'Insurance'], ['sgk_clearance', 'Social security clearance'], ['tax_clearance', 'Tax clearance'], ['payroll', 'Payroll of the workers'], ['other', 'Other'],
]);
export const DOC_SCOPES = L<[string, string][]>([['company', 'Company'], ['project', 'Project'], ['rfq', 'RFQ']]);

const notExpired = (d: VendorDoc, today: string) => !d.valid_until || d.valid_until.slice(0, 10) >= today;

/** A valid document of this kind for the context: company scope covers everything; project / RFQ scope only their own. */
export function validDoc(docs: VendorDoc[], kind: string, ctx: { project_id?: string | null; rfq_id?: string | null }, today: string): boolean {
  return docs.some((d) => d.kind === kind && notExpired(d, today) && (
    (d.scope ?? 'company') === 'company'
    || (d.scope === 'project' && !!d.project_id && d.project_id === ctx.project_id)
    || (d.scope === 'rfq' && !!d.rfq_id && d.rfq_id === ctx.rfq_id)));
}

/** The day from which a paper counts as ending soon: the last quarter of its own life, at least 7 and at most 30 days. Same rule as vendor_doc_warn_on() (0159). */
export function warnOn(d: Pick<VendorDoc, 'signed_on' | 'valid_until'>): string | null {
  if (!d.valid_until) return null;
  const end = Date.parse(d.valid_until.slice(0, 10) + 'T00:00:00Z');
  const life = d.signed_on ? Math.floor((end - Date.parse(d.signed_on.slice(0, 10) + 'T00:00:00Z')) / 864e5 / 4) : 30;
  return new Date(end - Math.min(30, Math.max(7, life)) * 864e5).toISOString().slice(0, 10);
}

/** Of each kind and scope the newest paper counts; the earlier ones are history. The one that ends first comes first. */
export function newestDocs<T extends VendorDoc & { created_at?: string | null }>(docs: T[]): { now: T[]; earlier: T[] } {
  const until = (d: T) => d.valid_until?.slice(0, 10) ?? '9999-12-31';
  const seen = new Set<string>(), now: T[] = [], earlier: T[] = [];
  for (const d of [...docs].sort((a, b) => until(b).localeCompare(until(a)) || String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))) {
    const k = [d.kind, d.scope ?? 'company', d.project_id ?? '', d.rfq_id ?? ''].join('|');
    (seen.has(k) ? earlier : now).push(d);
    seen.add(k);
  }
  return { now: now.reverse(), earlier };
}
