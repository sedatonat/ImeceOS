/** Committed cash outflow from approved open POs, by month, project and currency. Pure; months are 'YYYY-MM'. */

export type PoCashInput = {
  id: string;
  project_id: string;
  currency: string;
  total: number;                      // order total incl. VAT
  advance_pct?: number | null;
  retention_pct?: number | null;
  issued?: string | null;             // first approval date (ISO)
  delivery?: string | null;           // expected delivery date (ISO)
  plan?: { amount: number; due_date?: string | null }[];   // PO payment plan (wins when present)
  paid?: number;                      // already paid against the PO (same currency)
};
export type CashRow = { project_id: string; currency: string; month: string; amount: number };
export type Basis = 'plan' | 'terms';
export const UNDATED = 'Undated';

const num = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const r2 = (x: number) => Math.round(x * 100) / 100;
export function addMonth(m: string, k: number) {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + k, 1));
  return d.toISOString().slice(0, 7);
}

/** Expected payments of one PO before deducting what is already paid. */
export function poSchedule(p: PoCashInput, retentionMonths = 12): { basis: Basis; items: { month: string; amount: number }[] } {
  const plan = (p.plan ?? []).filter((x) => num(x.amount) !== 0);
  if (plan.length) return { basis: 'plan', items: plan.map((x) => ({ month: x.due_date ? x.due_date.slice(0, 7) : UNDATED, amount: num(x.amount) })) };
  const total = num(p.total);
  const adv = total * Math.min(100, Math.max(0, num(p.advance_pct))) / 100;
  const ret = total * Math.min(100, Math.max(0, num(p.retention_pct))) / 100;
  const del = p.delivery ? p.delivery.slice(0, 7) : UNDATED;
  const items = [
    { month: p.issued ? p.issued.slice(0, 7) : UNDATED, amount: adv },
    { month: del, amount: total - adv - ret },
    { month: del === UNDATED ? UNDATED : addMonth(del, retentionMonths), amount: ret },
  ].filter((x) => x.amount > 0);
  return { basis: 'terms', items };
}

/** Deducts paid amounts from the earliest items, moves overdue items to the current month, sums by project / currency / month. */
export function forecastPoOutflow(pos: PoCashInput[], opts: { today: string; retentionMonths?: number }): CashRow[] {
  const acc = new Map<string, CashRow>();
  for (const p of pos) {
    const items = poSchedule(p, opts.retentionMonths ?? 12).items
      .sort((a, b) => (a.month === UNDATED ? 1 : b.month === UNDATED ? -1 : a.month.localeCompare(b.month)));
    let paid = Math.max(0, num(p.paid));
    for (const it of items) {
      const take = Math.min(paid, it.amount);
      paid -= take;
      const left = it.amount - take;
      if (left <= 0.005) continue;
      const month = it.month !== UNDATED && it.month < opts.today ? opts.today : it.month;
      const key = `${p.project_id}|${p.currency}|${month}`;
      const row = acc.get(key) ?? { project_id: p.project_id, currency: p.currency, month, amount: 0 };
      row.amount = r2(row.amount + left);
      acc.set(key, row);
    }
  }
  return Array.from(acc.values()).sort((a, b) => a.project_id.localeCompare(b.project_id) || a.currency.localeCompare(b.currency) || a.month.localeCompare(b.month));
}
