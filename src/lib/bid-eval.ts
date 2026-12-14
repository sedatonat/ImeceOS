/** Weighted bid evaluation and total cost of ownership (0081). Pure functions; amounts are numbers. */

export type EvalSettings = {
  technical_weight: number;
  commercial_weight: number;
  financing_rate_pct: number;   // annual %
  min_tech_score: number;       // 0–100; below = fails the gate
};
export const DEFAULT_EVAL: EvalSettings = { technical_weight: 40, commercial_weight: 60, financing_rate_pct: 0, min_tech_score: 60 };

export type BidInput = {
  vendor_id: string;
  price: number;                  // quoted total in the bidder's currency
  fx: number;                     // bidder currency → RFQ currency
  freight?: number; duty?: number; installation?: number;
  warranty_credit?: number;       // deducted
  other_adjust?: number;          // + cost / − credit
  advance_pct?: number;           // % of price paid in advance
  advance_months?: number | null; // months the advance is paid before delivery
  tech_rejected?: boolean;        // existing technical result = not acceptable
  tech_score?: number | null;     // 0–100
};

export type TcoParts = { price: number; freight: number; duty: number; installation: number; financing: number; credit: number; total: number };

export type BidRow = BidInput & {
  tco: TcoParts;
  qualified: boolean;
  gate: 'ok' | 'rejected' | 'below_min' | 'no_score' | 'no_price';
  commercial: number | null;      // 0–100, lowest TCO = 100
  weighted: number | null;        // 0–100
  rankWeighted: number | null;
  rankTco: number | null;
  lowestPrice: boolean;           // lowest quoted price among qualified bids
  vsLowestPrice: number | null;   // TCO − TCO of the lowest-price bid (RFQ currency)
};

const n = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const r2 = (x: number) => Math.round(x * 100) / 100;

/** Financing cost of an advance: price × advance % × months × annual rate / 12. */
export function financingCost(price: number, advancePct: number, months: number, ratePct: number) {
  return Math.max(0, price) * (Math.max(0, advancePct) / 100) * Math.max(0, months) * (Math.max(0, ratePct) / 100) / 12;
}

/** TCO in the RFQ currency. */
export function tco(b: BidInput, ratePct: number): TcoParts {
  const fx = n(b.fx) > 0 ? n(b.fx) : 1;
  const price = n(b.price) * fx, freight = n(b.freight) * fx, duty = n(b.duty) * fx, installation = n(b.installation) * fx;
  const credit = (n(b.warranty_credit) - n(b.other_adjust)) * fx;
  const financing = financingCost(price, n(b.advance_pct), n(b.advance_months), ratePct);
  return { price: r2(price), freight: r2(freight), duty: r2(duty), installation: r2(installation), financing: r2(financing), credit: r2(credit),
    total: r2(price + freight + duty + installation + financing - credit) };
}

function rank(rows: BidRow[], key: (r: BidRow) => number, desc: boolean) {
  const q = rows.filter((r) => r.qualified).sort((a, b) => (desc ? key(b) - key(a) : key(a) - key(b)));
  const out = new Map<string, number>();
  q.forEach((r, i) => out.set(r.vendor_id, i > 0 && key(q[i - 1]) === key(r) ? out.get(q[i - 1].vendor_id)! : i + 1));
  return out;
}

/** Gate, commercial score (lowest TCO / TCO × 100), weighted score and both rankings. */
export function evaluateBids(bids: BidInput[], s: EvalSettings = DEFAULT_EVAL): BidRow[] {
  const tw = Math.max(0, n(s.technical_weight)), cw = Math.max(0, n(s.commercial_weight));
  const wsum = tw + cw || 1;
  const rows: BidRow[] = bids.map((b) => {
    const t = tco(b, n(s.financing_rate_pct));
    const gate: BidRow['gate'] = !(n(b.price) > 0) ? 'no_price' : b.tech_rejected ? 'rejected'
      : b.tech_score == null ? 'no_score' : n(b.tech_score) < n(s.min_tech_score) ? 'below_min' : 'ok';
    return { ...b, tco: t, qualified: gate === 'ok', gate, commercial: null, weighted: null, rankWeighted: null, rankTco: null, lowestPrice: false, vsLowestPrice: null };
  });
  const q = rows.filter((r) => r.qualified && r.tco.total > 0);
  const minTco = q.length ? Math.min(...q.map((r) => r.tco.total)) : 0;
  for (const r of q) {
    r.commercial = r2((minTco / r.tco.total) * 100);
    r.weighted = r2((tw * n(r.tech_score) + cw * r.commercial) / wsum);
  }
  const rw = rank(rows, (r) => r.weighted ?? -1, true), rt = rank(rows, (r) => r.tco.total, false);
  const qp = rows.filter((r) => r.qualified);
  const lp = qp.length ? qp.reduce((a, b) => (b.tco.price < a.tco.price ? b : a)) : null;
  for (const r of rows) {
    r.rankWeighted = rw.get(r.vendor_id) ?? null;
    r.rankTco = rt.get(r.vendor_id) ?? null;
    r.lowestPrice = !!lp && r.qualified && r.tco.price === lp.tco.price;
    r.vsLowestPrice = lp && r.qualified ? r2(r.tco.total - lp.tco.total) : null;
  }
  return rows;
}

/** RFQ settings: per-RFQ row wins, then the company policy, then built-in defaults. */
export function pickSettings(rfq?: Partial<EvalSettings> | null, company?: Partial<EvalSettings> | null): EvalSettings {
  const src = rfq ?? company ?? {};
  const v = (k: keyof EvalSettings) => (src[k] == null ? DEFAULT_EVAL[k] : n(src[k]));
  return { technical_weight: v('technical_weight'), commercial_weight: v('commercial_weight'), financing_rate_pct: v('financing_rate_pct'), min_tech_score: v('min_tech_score') };
}

// ───────── Bid rank, gap to best and spread (W3-16) ─────────
/** Spread above this % gets a warning on the bid tab (later: company policy). */
export const SPREAD_WARN_PCT = 40;
export type RankedBid = { vendor_id: string; total: number; rank: number | null; diffPct: number | null };

/**
 * Ranks bid totals that are already in one currency (the bid tab converts to TRY). A total of 0 or less
 * (no price / no exchange rate) is not ranked. Ties share a rank (1, 1, 3). diffPct = % above the best total;
 * spreadPct = (highest − lowest) / lowest × 100, 0 for a single bid.
 */
export function rankBids(totals: { vendor_id: string; total: number }[]): { rows: RankedBid[]; best: number | null; spreadPct: number } {
  const ok = totals.filter((t) => n(t.total) > 0).map((t) => n(t.total)).sort((a, b) => a - b);
  const best = ok.length ? ok[0] : null;
  const spreadPct = ok.length > 1 ? r2(((ok[ok.length - 1] - ok[0]) / ok[0]) * 100) : 0;
  const rows = totals.map((t) => {
    const v = n(t.total);
    if (!(v > 0) || best === null) return { vendor_id: t.vendor_id, total: v, rank: null, diffPct: null };
    return { vendor_id: t.vendor_id, total: v, rank: ok.findIndex((x) => x === v) + 1, diffPct: r2(((v - best) / best) * 100) };
  });
  return { rows, best, spreadPct };
}

// ───────── Award decision (W3-03) ─────────
/** Selected vendors that are not ranked first: a written reason is required for them. */
export function awardReasonNeeded(ranking: { vendor_id: string; rank: number | null }[], selected: string[]): string[] {
  const r = new Map(ranking.map((x) => [x.vendor_id, x.rank]));
  return selected.filter((v) => r.get(v) !== 1);
}
