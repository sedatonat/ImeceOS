/** 3-way match tolerances (0073). Price and quantity are checked separately; a line is an exception if EITHER limit is exceeded. */
export type Tolerance = { price_pct: number | null; price_abs: number | null; qty_pct: number | null; qty_abs: number | null };
export type TolRow = Partial<Tolerance> & { scope?: string | null; category?: string | null };

/** Behaviour before 0073: price within 1 %, invoiced quantity may not exceed received quantity. */
export const DEFAULT_TOLERANCE: Tolerance = { price_pct: 1, price_abs: null, qty_pct: 0, qty_abs: null };
const EPS = 1e-6;
const n = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

/** Category row wins over the company row; missing → default. */
export function pickTolerance(rows: TolRow[] | null | undefined, category?: string | null): Tolerance {
  const list = rows ?? [];
  const r = (category && list.find((x) => x.scope === 'category' && x.category === category)) || list.find((x) => (x.scope ?? 'company') === 'company');
  if (!r) return DEFAULT_TOLERANCE;
  return { price_pct: n(r.price_pct), price_abs: n(r.price_abs), qty_pct: n(r.qty_pct), qty_abs: n(r.qty_abs) };
}

/** The allowed deviation: the stricter of the set limits; no limit set → unlimited. */
function allowed(base: number, pct: number | null, abs: number | null) {
  const lims = [pct !== null ? (Math.abs(base) * pct) / 100 : null, abs].filter((x): x is number => x !== null);
  return lims.length ? Math.min(...lims) : Infinity;
}

export type MatchInput = { po_price: number; invoice_price: number; received_qty: number; invoiced_qty: number };
export function matchLine(x: MatchInput, t: Tolerance = DEFAULT_TOLERANCE) {
  const priceDiff = Math.abs(Number(x.invoice_price) - Number(x.po_price));
  const qtyOver = Number(x.invoiced_qty) - Number(x.received_qty);
  const priceExc = priceDiff > allowed(Number(x.po_price), t.price_pct, t.price_abs) + EPS;
  const qtyExc = qtyOver > allowed(Number(x.received_qty), t.qty_pct, t.qty_abs) + EPS;
  return { priceExc, qtyExc, exception: priceExc || qtyExc };
}
