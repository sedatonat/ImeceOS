/** Pure helpers for the control KPIs DREV, INVAPP and POACK (0095). */

/** Whole days from a to b (dates or timestamps); null when either is missing or unreadable. */
export function daysBetween(a?: string | null, b?: string | null): number | null {
  if (!a || !b) return null;
  const x = Date.parse(a.length <= 10 ? a + 'T00:00:00Z' : a), y = Date.parse(b.length <= 10 ? b + 'T00:00:00Z' : b);
  if (Number.isNaN(x) || Number.isNaN(y)) return null;
  return Math.round((y - x) / 864e5);
}

/** Average of the values that are present (null / undefined / NaN ignored); null when none. Rounded to 0.1. */
export function avgDays(values: (number | null | undefined)[]): number | null {
  const v = values.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  return v.length ? Math.round((v.reduce((a, x) => a + x, 0) / v.length) * 10) / 10 : null;
}

/** Share of lines whose date moved: moved / total, in percent (null when no lines). */
export function revisionRate(lines: { moved: boolean }[]): { moved: number; total: number; pct: number | null } {
  const moved = lines.filter((l) => l.moved).length;
  return { moved, total: lines.length, pct: lines.length ? Math.round((moved / lines.length) * 1000) / 10 : null };
}

export type DateChange = { po_id: string; line_id: string | null; field: string; old_value: string | null; new_value: string | null; changed_at: string };
export type DatedLine = { id: string; po_id: string; ros_date: string | null; po_delivery_date: string | null };

/**
 * The committed date of a line is the PO delivery date, else the line ROS (same rule as v_vendor_perf_lines).
 * A move is a logged change of that field where both the old and the new value are dates (first entry is not a move).
 * slip = last new value − first old value, in days.
 */
export function lineDateMoves(lines: DatedLine[], log: DateChange[]): { id: string; po_id: string; moved: boolean; slip: number | null }[] {
  const real = (c: DateChange) => !!c.old_value && !!c.new_value && c.old_value.slice(0, 10) !== c.new_value.slice(0, 10);
  const byPo = new Map<string, DateChange[]>(), byLine = new Map<string, DateChange[]>();
  for (const c of [...log].sort((a, b) => a.changed_at.localeCompare(b.changed_at))) {
    if (!real(c)) continue;
    if (c.field === 'delivery_date' && !c.line_id) byPo.set(c.po_id, [...(byPo.get(c.po_id) ?? []), c]);
    if (c.field === 'ros_date' && c.line_id) byLine.set(c.line_id, [...(byLine.get(c.line_id) ?? []), c]);
  }
  return lines.filter((l) => l.po_delivery_date || l.ros_date).map((l) => {
    const ch = (l.po_delivery_date || byPo.has(l.po_id) ? byPo.get(l.po_id) : byLine.get(l.id)) ?? [];
    return { id: l.id, po_id: l.po_id, moved: ch.length > 0, slip: ch.length ? daysBetween(ch[0].old_value, ch[ch.length - 1].new_value) : null };
  });
}
