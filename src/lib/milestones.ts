/** PO milestones (0095): kinds, standard templates and the state of one milestone. Pure. */
export const MILESTONE_KINDS = ['drawing_approval', 'material_ready', 'fat', 'ready_to_ship', 'shipment_lot', 'certificate_ready', 'delivered', 'other'] as const;
export type MilestoneKind = (typeof MILESTONE_KINDS)[number];
/** English labels; the screen passes them through tx(). */
export const MILESTONE_KIND_LABEL: Record<MilestoneKind, string> = {
  drawing_approval: 'Drawing approval', material_ready: 'Material ready', fat: 'Factory acceptance test (FAT)', ready_to_ship: 'Ready to ship',
  shipment_lot: 'Shipment lot', certificate_ready: 'Certificate ready', delivered: 'Delivered', other: 'Other',
};

/** daysBefore = planned date this many days before the PO delivery date (left empty when the PO has no delivery date). */
export type TemplateStep = { kind: MilestoneKind; daysBefore: number };
export const MILESTONE_TEMPLATES: Record<string, { label: string; steps: TemplateStep[] }> = {
  equipment: { label: 'Engineered equipment', steps: [
    { kind: 'drawing_approval', daysBefore: 120 }, { kind: 'material_ready', daysBefore: 60 }, { kind: 'fat', daysBefore: 30 },
    { kind: 'certificate_ready', daysBefore: 21 }, { kind: 'ready_to_ship', daysBefore: 21 }, { kind: 'delivered', daysBefore: 0 },
  ] },
  bulk: { label: 'Bulk material', steps: [
    { kind: 'material_ready', daysBefore: 30 }, { kind: 'certificate_ready', daysBefore: 14 }, { kind: 'ready_to_ship', daysBefore: 14 }, { kind: 'delivered', daysBefore: 0 },
  ] },
};

export function templateDate(delivery: string | null | undefined, daysBefore: number): string | null {
  if (!delivery) return null;
  const t = Date.parse(delivery.slice(0, 10) + 'T00:00:00Z');
  return Number.isNaN(t) ? null : new Date(t - daysBefore * 864e5).toISOString().slice(0, 10);
}

export type MilestoneLike = { planned_date?: string | null; forecast_date?: string | null; actual_date?: string | null };
export type MilestoneState = 'done' | 'late' | 'at_risk' | 'ok';

/**
 * done: actual date entered. late: the expected date (forecast, else planned) is before today.
 * at_risk: the expected date is after the line's ROS. ok: otherwise.
 */
export function milestoneState(m: MilestoneLike, today: string, ros?: string | null): MilestoneState {
  if (m.actual_date) return 'done';
  const exp = (m.forecast_date || m.planned_date || '').slice(0, 10);
  if (!exp) return 'ok';
  if (exp < today) return 'late';
  if (ros && exp > ros.slice(0, 10)) return 'at_risk';
  return 'ok';
}
