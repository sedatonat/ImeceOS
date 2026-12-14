import { L } from './tx';

/** Vendor prequalification (W3-08). No price anywhere (owner rule). */
export const PREQUAL_CHECKS = L<[string, string][]>([
  ['reputation', 'Market reputation'], ['financials', 'Financial standing'], ['references', 'References'], ['visit_report', 'Visit report'],
  ['quality_audit', 'Quality audit'], ['hse_audit', 'HSE audit'], ['risk_analysis', 'Risk analysis'],
]);
export const DEFAULT_CHECKS = ['reputation', 'financials', 'references', 'visit_report', 'quality_audit', 'hse_audit', 'risk_analysis'];
/** A "not OK" on one of these means rejection; on the others a conditional approval. */
export const CRITICAL_CHECKS = ['financials', 'quality_audit', 'hse_audit'];
export const PREQUAL_RESULTS = L<[string, string][]>([['pending', 'Pending'], ['approved', 'Approved'], ['conditional', 'Conditional approval'], ['rejected', 'Rejected']]);

export type PrequalCheck = { check_code: string; result: 'ok' | 'nok' | 'na' | string | null };

/**
 * Suggested decision from the check rows (the decision itself stays with the decider):
 * a required check without a result → incomplete; "not OK" on a critical check → rejected;
 * "not OK" only on non-critical checks → conditional; otherwise approved.
 */
export function prequalSuggestion(checks: PrequalCheck[], required: string[], critical: string[] = CRITICAL_CHECKS): 'approved' | 'conditional' | 'rejected' | 'incomplete' {
  const by = new Map(checks.filter((c) => c.result).map((c) => [c.check_code, c.result]));
  if (required.some((k) => !by.has(k))) return 'incomplete';
  const nok = Array.from(by.entries()).filter(([, r]) => r === 'nok').map(([k]) => k);
  if (nok.some((k) => critical.includes(k))) return 'rejected';
  return nok.length ? 'conditional' : 'approved';
}
