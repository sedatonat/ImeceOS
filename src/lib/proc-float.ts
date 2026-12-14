/** Procurement float vs ROS (0075). All dates ISO yyyy-mm-dd, arithmetic in whole days (UTC). */
const DAY = 864e5;
const addDays = (iso: string, d: number) => new Date(Date.parse(iso + 'T00:00:00Z') + d * DAY).toISOString().slice(0, 10);
const diffDays = (a: string, b: string) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / DAY);

export type FloatInput = {
  ros: string | null;               // required on site
  leadWeeks: number | null;         // manufacturing + delivery after the order
  approvalWeeks?: number | null;    // before the order (approval chain)
  inspectionWeeks?: number | null;  // inspection / FAT before shipment
  orderDate?: string | null;        // PO placed (null = not ordered yet)
  expectedDelivery?: string | null; // expeditor forecast or PO delivery date
  delivered?: boolean;              // fully received
  today: string;
};
export type FloatResult = {
  latestOrder: string | null;   // ROS − lead − approval − inspection
  expected: string | null;      // expected on site
  float: number | null;         // days: ROS − expected; negative = late
  lateVsRos: boolean;           // expected delivery later than ROS
  basis: 'delivered' | 'forecast' | 'ordered' | 'not-ordered' | 'no-ros';
};

export function procFloat(x: FloatInput): FloatResult {
  const lead = Math.max(0, Number(x.leadWeeks ?? 0)) * 7, appr = Math.max(0, Number(x.approvalWeeks ?? 0)) * 7, insp = Math.max(0, Number(x.inspectionWeeks ?? 0)) * 7;
  if (!x.ros) return { latestOrder: null, expected: x.expectedDelivery ?? null, float: null, lateVsRos: false, basis: 'no-ros' };
  const latestOrder = addDays(x.ros, -(lead + appr + insp));
  if (x.delivered) return { latestOrder, expected: null, float: null, lateVsRos: false, basis: 'delivered' };
  let expected: string, basis: FloatResult['basis'];
  if (x.expectedDelivery) { expected = x.expectedDelivery; basis = 'forecast'; }
  else if (x.orderDate) {
    // Ordered, no forecast: order date + lead + inspection, but never earlier than today.
    const e = addDays(x.orderDate, lead + insp); expected = e < x.today ? x.today : e; basis = 'ordered';
  } else { expected = addDays(x.today, appr + lead + insp); basis = 'not-ordered'; }
  const float = diffDays(x.ros, expected);
  return { latestOrder, expected, float, lateVsRos: expected > x.ros, basis };
}

/** Earliest non-empty date. */
export const earliest = (ds: (string | null | undefined)[]) => (ds.filter(Boolean) as string[]).sort()[0] ?? null;
