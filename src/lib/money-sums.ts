import { shortMoney } from './cash-weeks';
import { fmtNum } from './format';

/** Amounts of several currencies are never added up: "1,3 million TRY + 45.000 EUR", the largest first; more than `max` are left out. */
export function sums(rows: { amount: number | null | undefined; cur: string | null | undefined }[], max = 3): string {
  const by = new Map<string, number>();
  for (const r of rows) if (r.amount && r.cur) by.set(r.cur, (by.get(r.cur) ?? 0) + Number(r.amount));
  const list = [...by].filter(([, n]) => Math.abs(n) >= 0.5).sort((a, b) => b[1] - a[1]);
  return list.length ? list.slice(0, max).map(([c, n]) => `${Math.abs(n) >= 1e6 ? shortMoney(n) : fmtNum(n, 0)} ${c}`).join(' + ') + (list.length > max ? ' + …' : '') : '—';
}
