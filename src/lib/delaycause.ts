// Delay cause attribution for late PO deliveries and the OTD figure that leaves out non-vendor causes.

export const DELAY_CAUSE_KEYS = ['vendor', 'our_side', 'logistics', 'customs', 'force_majeure', 'design_change'] as const;
export type DelayCause = (typeof DELAY_CAUSE_KEYS)[number];

/** A late line is excused (left out of the adjusted OTD) only when a cause is set and it is not the vendor. */
export const excused = (cause: string | null | undefined) => !!cause && cause !== 'vendor';

/** On time ÷ (dated deliveries − excused late lines), in %, one decimal; null when nothing is left to count. */
export function otdExcluding(onTime: number, dated: number, excusedLate: number): number | null {
  const base = dated - excusedLate;
  return base > 0 ? Math.round((1000 * onTime) / base) / 10 : null;
}

/** Same figure from line facts (v_vendor_perf_lines + po_delay_causes). */
export function otdFromLines(lines: { delivered: boolean; committed_date: string | null; on_time: boolean; cause?: string | null }[]) {
  const dated = lines.filter((l) => l.delivered && l.committed_date);
  const onTime = dated.filter((l) => l.on_time).length;
  const ex = dated.filter((l) => !l.on_time && excused(l.cause)).length;
  return { dated: dated.length, onTime, excused: ex, pct: otdExcluding(onTime, dated.length, ex) };
}
