import { tx, L } from './tx';

export const STAGES = L(['MR ready', 'MR approval', 'RFQ issue', 'Quote collection', 'Technical evaluation', 'Commercial eval. / award', 'PO approval', 'Vendor document approval', 'Production / manufacturing', 'Inspection / dispatch', 'Delivery to site (ROS)']);

/** Kraljic: supply risk (1–3) × profit/cost impact (1–3). Schedule priority and follow-up frequency depend on this quadrant. */
export const kraljic = (risk?: number | null, impact?: number | null) => {
  if (!risk || !impact) return null;
  if (risk >= 2 && impact >= 2) return { k: 'strategic', l: tx('Strategic'), tone: 'text-danger', note: tx('Start early, alternative source, weekly follow-up') };
  if (risk >= 2) return { k: 'bottleneck', l: tx('Bottleneck'), tone: 'text-warn', note: tx('Stock / buffer, long lead monitoring') };
  if (impact >= 2) return { k: 'leverage', l: tx('Leverage'), tone: 'text-gold', note: tx('Competition, bulk buying, blanket order') };
  return { k: 'routine', l: tx('Routine'), tone: 'text-muted', note: tx('Simplify, minimum stock, catalogue') };
};
export const KRAL_ORDER: Record<string, number> = { strategic: 0, bottleneck: 1, leverage: 2, routine: 3 };
