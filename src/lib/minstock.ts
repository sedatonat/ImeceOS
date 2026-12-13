/**
 * Minimum stock suggestion. Stock position = on hand + on the way (still open on approved orders) + open requests
 * (requisitions not yet ordered + unapproved orders). Decision and suggested quantity follow the position,
 * so material that is on the way or already requested is not asked for twice.
 */
export type MinRule = { min_qty: number | string | null; reorder_qty?: number | string | null; lead_days: number | string; daily_usage: number | string; policy?: string | null; cover_days?: number | string | null };
export type MinNums = { on_hand?: number | string | null; on_order?: number | string | null; open_req?: number | string | null };
export type MinPlan = { h: number; onOrder: number; openReq: number; pos: number; min: number; rop: number; q: number; state: 'under' | 'reorder' | 'ok'; days: number | null };

export function minStockPlan(r: MinRule, n: MinNums): MinPlan {
  const h = Number(n.on_hand ?? 0), onOrder = Number(n.on_order ?? 0), openReq = Number(n.open_req ?? 0);
  const pos = h + onOrder + openReq;
  const min = Number(r.min_qty ?? 0), usage = Number(r.daily_usage ?? 0);
  const rop = min + Number(r.lead_days ?? 0) * usage;
  const gap = Math.max(rop - pos, 0);
  const state: MinPlan['state'] = pos < min ? 'under' : pos <= rop ? 'reorder' : 'ok';
  let q = 0;
  if (state !== 'ok') {
    if (r.policy === 'cover') q = gap + Number(r.cover_days ?? 0) * usage;
    else if (r.policy === 'eoq') q = Math.max(Math.round(Math.sqrt(2 * usage * 365 * 50)), Number(r.reorder_qty ?? 0), gap);
    else q = Number(r.reorder_qty ?? 0) || gap;
  }
  return { h, onOrder, openReq, pos, min, rop, q: Math.ceil(q), state, days: usage ? h / usage : null };
}
