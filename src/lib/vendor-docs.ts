import { L } from './tx';

/** Vendor documents (W3-07). Same validity rule as the database function vendor_valid_doc() (0093). */
export type VendorDoc = { id?: string; vendor_id?: string; kind: string; scope?: string | null; project_id?: string | null; rfq_id?: string | null; valid_until?: string | null };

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

/** Documents whose validity ends within `days` (expired ones included), soonest first. */
export function expiringDocs<T extends VendorDoc>(docs: T[], days: number, today: string): T[] {
  const lim = new Date(Date.parse(today + 'T00:00:00Z') + days * 864e5).toISOString().slice(0, 10);
  return docs.filter((d) => d.valid_until && d.valid_until.slice(0, 10) <= lim)
    .sort((a, b) => String(a.valid_until).localeCompare(String(b.valid_until)));
}
