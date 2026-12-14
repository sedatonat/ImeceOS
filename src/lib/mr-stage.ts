import type { Tone } from '@/components/ui';
import { L } from './tx';

/** Stage of an MR line (view v_mr_line_status, 0098), in process order. */
export const MR_STAGES = L<{ k: string; l: string; tone: Tone }[]>([
  { k: 'mr_draft', l: 'MR draft', tone: 'muted' },
  { k: 'mr_approval', l: 'MR in approval', tone: 'warn' },
  { k: 'mr_approved', l: 'Approved, no RFQ yet', tone: 'warn' },
  { k: 'rfq', l: 'In RFQ', tone: 'gold' },
  { k: 'awarded', l: 'Awarded, no order yet', tone: 'warn' },
  { k: 'po_approval', l: 'Order in approval', tone: 'warn' },
  { k: 'ordered', l: 'Ordered', tone: 'gold' },
  { k: 'shipped', l: 'Shipped', tone: 'info' },
  { k: 'qc_hold', l: 'Received · QC hold', tone: 'warn' },
  { k: 'received', l: 'Received', tone: 'ok' },
  { k: 'part_issued', l: 'Partly issued', tone: 'ok' },
  { k: 'issued', l: 'Issued', tone: 'ok' },
  { k: 'cancelled', l: 'Declined', tone: 'danger' },
]);
/** Stages that are not finished: everything except fully issued, declined and draft. */
export const OPEN_STAGES = ['mr_approval', 'mr_approved', 'rfq', 'awarded', 'po_approval', 'ordered', 'shipped', 'qc_hold', 'received', 'part_issued'];
export const stageLabel = (k: string) => MR_STAGES.find((s) => s.k === k)?.l ?? k;
