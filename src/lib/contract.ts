/**
 * Wave 4 · orders and contracts (0097): contract stage list, payment triggers and vendor claims.
 * Pure helpers shared by the order screen, the alert centre and the tests. Same rules as the database guards.
 */
import { tx, L } from './tx';

export const STEP_ROLES = ['procurement', 'doc_control', 'contracts', 'finance', 'legal', 'project'] as const;
export type StepRole = (typeof STEP_ROLES)[number];
export const stepRoleLabel = (r: string): string =>
  L({ procurement: 'Procurement', doc_control: 'Document control', contracts: 'Contracts', finance: 'Finance', legal: 'Legal', project: 'Project' } as Record<string, string>)[r] ?? r;

export type StepTemplate = { code: string; name_en: string; name_tr: string; owner_role: string; sort: number; required: boolean; before_approval: boolean; is_signed_marker: boolean; active: boolean };

/** Steps that must be done before the order goes to approval and are not yet done (the database does the same check). */
export function missingSteps(templates: StepTemplate[], done: Iterable<string>): StepTemplate[] {
  const d = new Set(done);
  return templates.filter((t) => t.active && t.required && t.before_approval && !d.has(t.code)).sort((a, b) => a.sort - b.sort);
}

/** Done / total of the active, required steps. */
export function stepProgress(templates: StepTemplate[], done: Iterable<string>): { done: number; total: number; signed: boolean } {
  const d = new Set(done);
  const req = templates.filter((t) => t.active && t.required);
  return { done: req.filter((t) => d.has(t.code)).length, total: req.length, signed: templates.some((t) => t.is_signed_marker && d.has(t.code)) };
}

export type PlanTrigger = 'date' | 'milestone' | 'delivery' | 'acceptance';
export const PLAN_TRIGGERS: PlanTrigger[] = ['date', 'milestone', 'delivery', 'acceptance'];
export const planTriggerLabel = (k: string): string =>
  L({ date: 'On a date', milestone: 'On a milestone', delivery: 'On delivery', acceptance: 'On acceptance' } as Record<string, string>)[k] ?? k;
export const PLAN_STATUS = ['not_due', 'due', 'claimed', 'paid'] as const;
export const planStatusLabel = (k: string): string =>
  L({ not_due: 'Not due', due: 'Due', claimed: 'Claimed', paid: 'Paid' } as Record<string, string>)[k] ?? k;

/** Why a payment line is not due yet; null = its condition is met (mirrors po_plan_condition in 0097). */
export function planCondition(l: { trigger_type: string; milestone_actual?: string | null; milestone_id?: string | null; accepted_at?: string | null }, deliveryComplete: boolean): string | null {
  if (l.trigger_type === 'milestone') {
    if (!l.milestone_id) return tx('No milestone is linked');
    return l.milestone_actual ? null : tx('The milestone is not completed');
  }
  if (l.trigger_type === 'delivery') return deliveryComplete ? null : tx('The goods have not been fully received');
  if (l.trigger_type === 'acceptance') return l.accepted_at ? null : tx('The acceptance is not recorded');
  return null;
}

export const CLAIM_KINDS = ['overbilling', 'fx_difference', 'return', 'damage', 'penalty', 'advance_refund', 'camp', 'property', 'material', 'utility'] as const;
export const claimKindLabel = (k: string): string =>
  L({ overbilling: 'Over-invoicing', fx_difference: 'FX difference', return: 'Return', damage: 'Damage', penalty: 'Penalty', advance_refund: 'Advance refund', camp: 'Camp and meals', property: 'Property', material: 'Missing material', utility: 'Power, water, gas' } as Record<string, string>)[k] ?? k;
export const CLAIM_OPEN = ['open', 'agreed'] as const;
export const CLAIM_CLOSED = ['credit_note', 'offset', 'refunded', 'written_off'] as const;
export const claimStatusLabel = (k: string): string =>
  L({ open: 'Open', agreed: 'Agreed', credit_note: 'Credit note', offset: 'Offset', refunded: 'Refunded', written_off: 'Written off' } as Record<string, string>)[k] ?? k;
export const isClaimOpen = (s: string) => (CLAIM_OPEN as readonly string[]).includes(s);

/** Age bucket of an open claim by the days since it was recorded. */
export function claimAgeBucket(days: number): '0_30' | '31_60' | '61_90' | '90_plus' {
  return days <= 30 ? '0_30' : days <= 60 ? '31_60' : days <= 90 ? '61_90' : '90_plus';
}

/** Scope guard (same arithmetic as po_line_scope_guard): can this line be ordered? */
export function scopeCheck(o: { mrQty: number; orderedElsewhere: number; thisQty: number; hasDeviation?: boolean }): { ok: boolean; remaining: number } {
  const remaining = o.mrQty - o.orderedElsewhere;
  return { ok: o.hasDeviation === true || o.thisQty <= remaining + 1e-9, remaining };
}
