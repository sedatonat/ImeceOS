// Approval tracking: what the database function approval_tracker (0131) returns, and how the page groups it.
import { roleLabel } from './approval';
import { fmtDay } from './format';
import { tx, L } from './tx';

export type Kind = 'mr' | 'po' | 'receipt' | 'leave' | 'expense' | 'task';
export type Row = {
  kind: Kind; id: string; number: string | null; title: string | null; sender: string | null; mine: boolean; state: 'waiting' | 'suspended' | 'approved' | 'declined'; role: string | null; step: number; steps: number | null;
  since: string; people: string[]; count: number; by: string | null; at: string | null; remark: string | null; link: string; reminded: string | null;
};
export const KIND: Record<Kind, string> = L<Record<Kind, string>>({ mr: 'Requisition', po: 'Order', receipt: 'Goods received', leave: 'Leave', expense: 'Expense', task: 'Task' });
const LEAVE: Record<string, string> = L({ annual: 'annual leave', sick: 'sick leave', unpaid: 'unpaid leave', excuse: 'excused leave', other: 'other leave' }, true);

export const waitDays = (since: string, now: number) => Math.max(0, Math.floor((now - Date.parse(since)) / 864e5));
/** Over 7 days is late, over 3 days is worth a look. */
export const waitTone = (days: number) => (days > 7 ? 'danger' : days > 3 ? 'warn' : 'muted') as 'danger' | 'warn' | 'muted';
export const isWaiting = (r: Row) => r.state === 'waiting' || r.state === 'suspended';
/** Nobody holds the role: the record cannot move until an administrator gives the role to someone. */
export const isStuck = (r: Row) => isWaiting(r) && r.count === 0;

export function rowTitle(r: Row): string {
  if (r.kind === 'leave') { const [kind, from, to] = (r.title ?? '').split('|'); return `${LEAVE[kind] ?? kind} · ${fmtDay(from)} – ${fmtDay(to)}`; }
  return r.title || (r.kind === 'receipt' ? tx('Material receipt') : '');
}
/** Who has it now: the names when they are few, otherwise the step and the number of people. */
export function holder(r: Row): string {
  if (!r.count) return tx('Nobody has this role');
  const more = r.count - r.people.length;
  return r.people.join(', ') + (more > 0 ? ` ${tx('and {n} more', { n: more })}` : '');
}
export const stepName = (r: Row) => (r.role ? roleLabel(r.role) : r.kind === 'leave' ? tx('Leave approval') : r.kind === 'expense' ? tx('Expense approval') : tx('Step {n}', { n: r.step }));

/** Roles without a holder and how many records each of them stops. */
export function emptyRoles(rows: Row[]) {
  const m = new Map<string, number>();
  rows.filter((r) => isStuck(r) && r.role).forEach((r) => m.set(r.role!, (m.get(r.role!) ?? 0) + 1));
  return Array.from(m, ([role, n]) => ({ role, n })).sort((a, b) => b.n - a.n);
}
