/** Pareto analysis (M63). Pure: sorts causes by size and adds the cumulative share. */
export type ParetoIn = { key: string; label: string; value: number; href?: string; prev?: number };
export type ParetoRow = ParetoIn & { share: number; cum: number; vital: boolean; other?: boolean };
export type ParetoOut = { rows: ParetoRow[]; total: number; vitalCount: number; threshold: number };

/**
 * Items are sorted by value (largest first); zero and negative values are dropped. At most `top` rows are kept, the rest
 * are summed into one "other" row at the end. `vital` marks the rows needed to reach `threshold` percent (default 80);
 * the row that crosses the line is included. The threshold is a screen setting, not a law of nature.
 */
export function pareto(items: ParetoIn[], opts: { top?: number; threshold?: number; otherLabel?: string } = {}): ParetoOut {
  const top = Math.max(1, Math.floor(opts.top ?? 10));
  const threshold = Math.min(100, Math.max(1, opts.threshold ?? 80));
  const list = items.filter((i) => Number.isFinite(i.value) && i.value > 0).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const total = list.reduce((a, i) => a + i.value, 0);
  const head = list.slice(0, top);
  const rest = list.slice(top);
  const rows: ParetoIn[] = [...head];
  let other: ParetoIn | null = null;
  if (rest.length) other = { key: '__other', label: opts.otherLabel ?? 'Other', value: rest.reduce((a, i) => a + i.value, 0), prev: rest.some((i) => i.prev !== undefined) ? rest.reduce((a, i) => a + (i.prev ?? 0), 0) : undefined };
  if (other) rows.push(other);
  let run = 0, vitalCount = 0;
  const out = rows.map((r) => {
    const before = total ? (run / total) * 100 : 0;
    run += r.value;
    const isOther = other !== null && r === other;
    const vital = !isOther && before < threshold;
    if (vital) vitalCount++;
    return { ...r, share: total ? (r.value / total) * 100 : 0, cum: total ? (run / total) * 100 : 0, vital, other: isOther || undefined };
  });
  return { rows: out, total, vitalCount, threshold };
}

/** Start date of a period option: 'q' this quarter, 'q-1' last quarter, 'y' last 12 months, 'all'. Returns [from, to) in ISO dates. */
export function periodRange(p: string, today: string): [string | null, string | null] {
  const d = new Date(today + 'T00:00:00Z');
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  const q0 = new Date(Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1));
  if (p === 'q') return [iso(q0), null];
  if (p === 'q-1') return [iso(new Date(Date.UTC(q0.getUTCFullYear(), q0.getUTCMonth() - 3, 1))), iso(q0)];
  if (p === 'y') return [iso(new Date(Date.UTC(d.getUTCFullYear() - 1, d.getUTCMonth(), d.getUTCDate()))), null];
  return [null, null];
}
