/**
 * Quote-threshold policy and order splitting (W3-04). Same rule as the database guard po_quote_rule_guard() and the
 * view v_po_split_suspects (0093). Amounts must already be in the policy currency (net of VAT).
 */
export type QuotePolicy = {
  id?: string;
  project_id?: string | null;
  currency: string;
  threshold_amount: number;
  min_quotes: number;
  split_window_days: number;
  exempt_bidding_types: string[];
  public_law?: boolean;
  active: boolean;
};
export type QuoteNeed = 'no_rfq' | 'below_min_quotes';

export const DEVIATION_TYPES = ['no_rfq', 'below_min_quotes', 'not_top_ranked', 'split_order', 'after_the_fact', 'over_mr_qty', 'contract_gate', 'other'] as const;

/** Project row wins over the company row; no row = no rule. */
export function effectivePolicy(company?: QuotePolicy | null, project?: QuotePolicy | null): QuotePolicy | null {
  return project ?? company ?? null;
}

/** Is the order allowed to go to approval without a deviation? `quotes` = vendors that quoted on its RFQ. */
export function quoteRuleCheck(o: { total: number; quotes: number; hasRfq: boolean; biddingType?: string | null; policy: QuotePolicy | null }): { ok: boolean; need: QuoteNeed | null } {
  const p = o.policy;
  if (!p || !p.active) return { ok: true, need: null };
  if (o.biddingType && (p.exempt_bidding_types ?? []).includes(o.biddingType)) return { ok: true, need: null };
  if (!(Number(o.total) >= Number(p.threshold_amount))) return { ok: true, need: null };
  if (!o.hasRfq) return { ok: false, need: 'no_rfq' };
  if (Number(o.quotes) >= Number(p.min_quotes)) return { ok: true, need: null };
  return { ok: false, need: 'below_min_quotes' };
}

export type SplitPo = { id: string; vendor_id: string | null; commodity?: string | null; date: string; total: number; bidding_type?: string | null };
const day = (d: string) => Math.floor(Date.parse(d.slice(0, 10) + 'T00:00:00Z') / 864e5);

/**
 * Orders that look split: same vendor and commodity within ± split_window_days, each one below the threshold,
 * together at or above it. Returns the ids of the flagged orders (warning only).
 */
export function splitSuspects(pos: SplitPo[], policy: QuotePolicy | null): string[] {
  if (!policy || !policy.active || !(policy.threshold_amount > 0)) return [];
  const exempt = new Set(policy.exempt_bidding_types ?? []);
  const small = pos.filter((p) => p.vendor_id && !exempt.has(p.bidding_type ?? '') && Number(p.total) < policy.threshold_amount);
  const out: string[] = [];
  for (const a of small) {
    const near = small.filter((b) => b.vendor_id === a.vendor_id && (b.commodity ?? null) === (a.commodity ?? null) && Math.abs(day(b.date) - day(a.date)) <= policy.split_window_days);
    const sum = near.reduce((s, b) => s + Number(b.total), 0);
    if (near.length >= 2 && sum >= policy.threshold_amount) out.push(a.id);
  }
  return out;
}
