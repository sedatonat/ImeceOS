// Documents a company wants to see before it pays (0132). A gap warns, it never stops the payment.
import type { SupabaseClient } from '@supabase/supabase-js';
import { DOC_KINDS } from './vendor-docs';
import { fmtDay } from './format';
import { tx, L } from './tx';

export type DocState = 'ok' | 'soon' | 'expired' | 'missing';
export type PayDoc = { kind: string; until: string | null; state: DocState };
/** The kinds a rule can ask for; the same list as the check on payment_doc_rules. */
export const RULE_KINDS = ['sgk_clearance', 'tax_clearance', 'insurance', 'payroll', 'iso45001', 'tax_certificate', 'activity_certificate', 'sgk_month'];
export const APPLIES = L<[string, string][]>([['subcontract', 'Subcontractors only'], ['all', 'Every vendor']]);
export const docName = (k: string) => (k === 'sgk_month' ? tx('Social security declaration of the month') : DOC_KINDS.find(([x]) => x === k)?.[1] ?? k);

export const gaps = (docs: PayDoc[]) => docs.filter((d) => d.state === 'missing' || d.state === 'expired');
/** The worst state decides the row. */
export const worst = (docs: PayDoc[]): DocState => (['missing', 'expired', 'soon'] as const).find((s) => docs.some((d) => d.state === s)) ?? 'ok';
/** The monthly declaration is not a paper with a date: it is there and paid, or it is not (pr_firm_gap). */
export const docLine = (d: PayDoc) =>
  d.kind === 'sgk_month' ? (d.state === 'ok' ? tx('{d}: declared and paid', { d: docName(d.kind) }) : tx('{d}: missing or not paid', { d: docName(d.kind) })) :
  d.state === 'missing' ? tx('{d}: not on file', { d: docName(d.kind) }) : d.state === 'expired' ? tx('{d}: expired on {t}', { d: docName(d.kind), t: fmtDay(d.until) })
    : d.until ? tx('{d}: valid until {t}', { d: docName(d.kind), t: fmtDay(d.until) }) : tx('{d}: on file', { d: docName(d.kind) });

/** Checks for the given vendor and project pairs. A failure is shown to the user, not taken for "nothing missing". */
export async function payDocs(s: SupabaseClient, pairs: { vendor_id: string | null; project_id: string | null }[]): Promise<{ of: (vendor: string | null, project: string | null) => PayDoc[]; error?: string }> {
  const seen = new Map(pairs.filter((x) => x.vendor_id).map((x) => [`${x.vendor_id}|${x.project_id ?? ''}`, { v: x.vendor_id, p: x.project_id }]));
  if (!seen.size) return { of: () => [] };
  const { data, error } = await s.rpc('payment_doc_checks', { p_pairs: Array.from(seen.values()) });
  const m = new Map(((data ?? []) as any[]).map((r) => [`${r.vendor_id}|${r.project_id ?? ''}`, r.docs as PayDoc[]]));
  return { of: (v, p) => m.get(`${v}|${p ?? ''}`) ?? [], error: error?.message };
}
