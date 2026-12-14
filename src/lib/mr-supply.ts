// Stock and duplicate check on an MR line (W3-09). Mirrors v_mr_line_supply / mr_supply_numbers (migration 0094).
// Pure functions: no imports, so node tests can load this file directly.

export type SupplyRow = {
  open_mr_qty?: number | string | null;
  open_po_qty?: number | string | null;
  free_qty_project?: number | string | null;
  free_qty_central?: number | string | null;
};
export type SupplyKind = 'own_stock' | 'central_stock' | 'open_mr' | 'open_po';
export type SupplyHit = { kind: SupplyKind; qty: number; ref: keyof SupplyRow };

const ORDER: [SupplyKind, keyof SupplyRow][] = [
  ['own_stock', 'free_qty_project'],
  ['central_stock', 'free_qty_central'],
  ['open_mr', 'open_mr_qty'],
  ['open_po', 'open_po_qty'],
];

/** What is already in sight for this line: free stock first, then open requests and open orders. Zero rows give []. */
export function supplyHits(row: SupplyRow | null | undefined): SupplyHit[] {
  if (!row) return [];
  const out: SupplyHit[] = [];
  for (const [kind, ref] of ORDER) {
    const qty = Number(row[ref] ?? 0);
    if (Number.isFinite(qty) && qty > 1e-9) out.push({ kind, qty, ref });
  }
  return out;
}

/** True when the line needs a reason before the MR can go to approval (the database guard asks the same). */
export function needsReason(row: SupplyRow & { stock_check_reason?: string | null }): boolean {
  return supplyHits(row).length > 0 && !String(row.stock_check_reason ?? '').trim();
}
