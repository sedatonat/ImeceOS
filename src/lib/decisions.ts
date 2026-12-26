// Decisions on one page (0173): what waits for the signed-in person, and what the facts of a record mean for the decision.
import type { SupabaseClient } from '@supabase/supabase-js';
import { roleLabel } from './approval';
import { fmtDay, fmtMoney, fmtNum, pctText } from './format';
import { BIDDING } from './grids';
import { stepLabel } from './overage';
import { tx, L } from './tx';

export type Kind = 'po' | 'mr' | 'overage' | 'receipt' | 'task' | 'expense' | 'leave';
/** In the order in which they are listed: money that will be spent first, the many small ones last. */
export const KINDS = L<[Kind, string][]>([['po', 'Orders'], ['mr', 'Requisitions'], ['overage', 'Quantity overage'], ['receipt', 'Goods received'], ['task', 'Task cards'], ['expense', 'Expenses'], ['leave', 'Leave']]);
const ONE: Record<Kind, string> = L<Record<Kind, string>>({ po: 'Order', mr: 'Requisition', overage: 'Quantity overage', receipt: 'Goods received', task: 'Task card', expense: 'Expense', leave: 'Leave' });
export const kindName = (k: Kind) => ONE[k];
export type Mine = {
  kind: Kind; id: string; doc: string; number: string | null; title: string | null; project: string | null; sender: string | null; urgency: string | null; due: string | null; amount: number | null; currency: string | null; pct: number | null;
  role: string | null; step: number; steps: number | null; hold: boolean; since: string;
};

/** Everything that waits for the signed-in person, orders first and the longest waiting first among equals. */
export async function decisionsOf(s: SupabaseClient): Promise<Mine[]> {
  const { data, error } = await s.rpc('approval_mine');
  if (error) throw new Error(error.message);
  const rank = new Map(KINDS.map(([k], i) => [k, i])), hot = (m: Mine) => (m.urgency === 'critical' ? 0 : m.urgency === 'urgent' ? 1 : 2);
  // What was put on hold comes last: whoever did that wants to see the others first.
  return ((data ?? []) as Mine[]).sort((a, b) => Number(a.hold) - Number(b.hold) || rank.get(a.kind)! - rank.get(b.kind)! || hot(a) - hot(b) || a.since.localeCompare(b.since));
}

export const recordHref = (m: { kind: string; doc: string; number?: string | null }) =>
  m.kind === 'po' || m.kind === 'overage' ? `/app/orders/${m.doc}` : m.kind === 'mr' ? `/app/requisitions/${m.doc}` : m.kind === 'receipt' ? `/app/warehouse/${m.doc}` : m.kind === 'task' ? `/app/tasks/i/${m.number}` : m.kind === 'leave' ? '/app/hr?durum=pending' : '/app/cost/expenses';

const LEAVE: Record<string, string> = L({ annual: 'annual leave', sick: 'sick leave', unpaid: 'unpaid leave', excuse: 'excused leave', other: 'other leave' }, true);
export const leaveName = (k?: string | null) => LEAVE[k ?? ''] ?? k ?? '';
/** The line under the number: what it is about. Leaves arrive as kind|first day|last day|days. */
export function mineTitle(m: { kind: string; title: string | null }) {
  if (m.kind === 'leave') { const [kind, from, to, days] = (m.title ?? '').split('|'); return `${leaveName(kind)} · ${fmtDay(from)} – ${fmtDay(to)} · ${tx('{n} working days', { n: fmtNum(days, 1) })}`; }
  return m.title || (m.kind === 'receipt' ? tx('Material receipt') : '');
}
export function mineRole(m: Mine) {
  if (m.kind === 'overage') { const [kind, role] = (m.role ?? '').split('|'); return stepLabel(kind, role || null); }
  return m.role ? roleLabel(m.role) : '';
}

export type Line = { item_no?: number; description: string; qty: number; unit: string | null; price?: number | null; currency?: string; total?: number | null; last_price?: number | null; last_currency?: string | null; last_on?: string | null; last_vendor?: string | null; pct?: number | null; free?: number | null; coming?: number | null; ordered?: number | null; before?: number | null };
export type Budget = { code: string; name: string | null; currency: string; budget: number; used: number; waiting: number; this: number };
export type Quote = { vendor: string; total: number | null; currency: string; try: number | null; lead_days: number | null; tech: string | null; out: boolean; chosen: boolean };
export type FactStep = { step: number; role?: string; label?: string; decision: string; by: string | null; at: string | null; remarks: string | null };
export type Facts = { kind: Kind; id: string; doc: string; head: Record<string, any>; lines: Line[]; budget: Budget[] | null; coded: boolean; quotes: Quote[]; steps: FactStep[]; files: { id: string; file: string }[] };

export async function factsOf(s: SupabaseClient, kind: string, id: string): Promise<Facts | null> {
  const { data, error } = await s.rpc('approval_facts', { p_kind: kind, p_id: id });
  if (error) throw new Error(error.message);
  return data as Facts | null;
}

export type Signal = { tone: 'ok' | 'warn' | 'danger' | 'muted'; text: string };
const DAY = 864e5, days = (from: string, to: string) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / DAY);
const pct = (v: number) => pctText(fmtNum(Math.abs(v), 1));
export const whole = (v: number, cur: string) => `${fmtNum(Math.round(v), 0)} ${cur}`;
/** What is left of a budget after this record, and after everything else that is in approval. */
export const leftOf = (b: Budget) => ({ left: b.budget - b.used - b.this, all: b.budget - b.used - b.this - b.waiting });

/** What a person who decides has to look at, the worst first. Only what the record itself says: nothing is guessed. */
export function signalsOf(f: Facts, today: string): Signal[] {
  const h = f.head, out: Signal[] = [], add = (tone: Signal['tone'], text: string) => { out.push({ tone, text }); };

  if ((f.kind === 'po' || f.kind === 'mr') && h.net !== null && h.net !== undefined) {
    for (const b of f.budget ?? []) {
      const { left, all } = leftOf(b), w = b.name || b.code;
      if (left < 0) add('danger', tx('Goes over the budget of {w} by {a}.', { w, a: whole(-left, b.currency) }));
      else if (all < 0) add('warn', tx('The budget of {w} is enough for this record, but not together with the other orders in approval ({a}).', { w, a: whole(b.waiting, b.currency) }));
      else add('ok', tx('The budget of {w} is enough: {a} is left afterwards.', { w, a: whole(left, b.currency) }));
    }
    if (!f.budget?.length) add('warn', f.coded ? tx('No budget is entered for this kind of work.') : tx('The lines have no budget code, so the budget cannot be checked.'));
    else if (h.no_code > 0) add('warn', tx('{n} lines have no budget code.', { n: h.no_code }));
    if (h.price_pct !== null && h.price_pct !== undefined) {
      const p = Number(h.price_pct), part = h.price_lines < h.line_count ? ` ${tx('({n} of {m} lines could be compared)', { n: h.price_lines, m: h.line_count })}` : '';
      if (Math.abs(p) < 3) add('ok', tx('Prices are about the same as at the last purchase.') + part);
      else add(p > 15 ? 'danger' : p > 0 ? 'warn' : 'ok', (p > 0 ? tx('{p} dearer than the last purchase.', { p: pct(p) }) : tx('{p} cheaper than the last purchase.', { p: pct(p) })) + part);
    } else if (h.line_count > 0 && !h.no_price) add('muted', tx('None of these materials was bought before.'));
  }
  if (f.kind === 'po') {
    const q = f.quotes.filter((x) => !x.out && x.try !== null), mine = q.find((x) => x.chosen);
    if (q.length === 1) add('warn', tx('Only one quote was received.'));
    else if (q.length && mine) {
      const over = (mine.try! / q[0].try! - 1) * 100;
      add(over > 0.05 ? 'warn' : 'ok', over > 0.05 ? tx('The chosen quote is {p} above the lowest of {n} quotes.', { p: pct(over), n: q.length }) : tx('The lowest of {n} quotes was chosen.', { n: q.length }));
    } else if (!f.quotes.length) add('warn', tx('No quotes were compared: {r}', { r: [BIDDING.find(([k]) => k === h.bidding_type)?.[1], h.sole_reason].filter(Boolean).join(' · ') || tx('no reason is written') }));
    const chosen = f.quotes.find((x) => x.chosen);
    if (chosen?.tech === 'rejected') add('danger', tx('The technical evaluation refused this quote.'));
    if (h.est_pct !== null && h.est_pct !== undefined && Math.abs(h.est_pct) >= 3) add(h.est_pct > 10 ? 'warn' : 'ok', h.est_pct > 0 ? tx('{p} above the estimate of the requisition.', { p: pct(h.est_pct) }) : tx('{p} below the estimate of the requisition.', { p: pct(h.est_pct) }));
    if (h.delivery_date && h.delivery_date < today) add('danger', tx('The delivery date has already passed ({d}).', { d: fmtDay(h.delivery_date) }));
    else if (h.delivery_date && h.needed_on) {
      const late = days(h.needed_on, h.delivery_date);
      add(late > 0 ? 'warn' : 'ok', late > 0 ? tx('Delivery is {n} days after the day it is needed ({d}).', { n: late, d: fmtDay(h.needed_on) }) : tx('Delivery is in time for the day it is needed ({d}).', { d: fmtDay(h.needed_on) }));
    }
    add('muted', h.vendor_orders ? tx('{n} earlier orders with this supplier.', { n: h.vendor_orders }) : tx('First order with this supplier.'));
  }
  if (f.kind === 'mr') {
    if (h.in_stock > 0) add('warn', tx('{n} of {m} lines lie free in the warehouse: buying may not be needed.', { n: h.in_stock, m: h.line_count }));
    if (h.part_stock > 0) add('muted', tx('Part of {n} lines lies free in the warehouse.', { n: h.part_stock }));
    if (h.coming > 0) add('muted', tx('The material of {n} lines is already on order for this project.', { n: h.coming }));
    if (h.no_price > 0) add('warn', tx('{n} lines have no estimated price.', { n: h.no_price }));
    if (h.needed_on) {
      const n = days(today, h.needed_on), d = fmtDay(h.needed_on);
      add(n < 0 ? 'danger' : n < 21 ? 'warn' : 'ok', n < 0 ? tx('The day it is needed has passed ({d}).', { d }) : tx('Needed on {d}: {n} days are left.', { d, n }));
    }
    if (h.urgency === 'critical' || h.urgency === 'urgent') add('warn', h.urgency_reason ? tx('Marked as urgent: {r}', { r: h.urgency_reason }) : tx('Marked as urgent, without a reason.'));
  }
  if (f.kind === 'overage') add('warn', tx('{p} more than the approved requisition.', { p: pct(Number(h.pct)) }));
  if (f.kind === 'receipt') {
    if (h.over > 0) add('danger', tx('{n} lines are more than was ordered.', { n: h.over }));
    if (h.short > 0) add('muted', tx('{n} lines are not complete yet.', { n: h.short }));
    if (!h.over && !h.short && h.orders) add('ok', tx('The quantities match the order.'));
    if (!h.delivery_note_no) add('warn', tx('No delivery note number is written.'));
    if (!f.files.length) add('warn', tx('No document or photo is attached.'));
  }
  if (f.kind === 'leave') {
    if (h.remaining !== undefined && h.remaining !== null) {
      const left = Number(h.remaining) - Number(h.days);
      add(left < 0 ? 'danger' : 'ok', left < 0 ? tx('{n} days more than the leave that is left.', { n: fmtNum(-left, 1) }) : tx('{n} days of leave are left afterwards.', { n: fmtNum(left, 1) }));
    }
    if (h.peers > 0) add(h.away ? (crowded({ peers: h.peers, away: h.away }) ? 'warn' : 'muted') : 'ok', h.away ? tx('{a} of the {n} others who do the same work here are away on these days.', { a: h.away, n: h.peers }) : tx('Nobody else who does the same work here is away on these days.'));
    if (h.end < today) add('warn', tx('These days are already over.')); else if (h.start < today) add('warn', tx('The leave has already begun.'));
  }
  if (f.kind === 'expense') {
    add(f.files.length ? 'ok' : 'warn', f.files.length ? tx('A receipt is attached.') : tx('No receipt is attached.'));
    for (const x of (h.same ?? []).slice(0, 2)) add('danger', tx('The same amount was also entered for {d}.', { d: fmtDay(x.spent_on) }));
    if (h.month_count > 1) add('muted', tx('{n} expenses in that month, {a} in total.', { n: h.month_count, a: whole(h.month_try, 'TRY') }));
    if (days(h.spent_on, today) > 60) add('warn', tx('Spent {n} days ago.', { n: days(h.spent_on, today) }));
  }
  if (f.kind === 'task') {
    if (h.checks > 0) add(h.checked < h.checks ? 'warn' : 'ok', h.checked < h.checks ? tx('{a} of {n} checklist lines are done.', { a: h.checked, n: h.checks }) : tx('The whole checklist is done.'));
    if (h.due && h.due < today) add('warn', tx('The card is {n} days late.', { n: days(h.due, today) }));
  }
  const order = { danger: 0, warn: 1, ok: 2, muted: 3 };
  return out.map((x, i) => ({ x, i })).sort((a, b) => order[a.x.tone] - order[b.x.tone] || a.i - b.i).map(({ x }) => x);
}

/** More than a fifth of those who do the same work would be away. */
export const crowded = (h: { peers: number; away: number }) => h.away > 0 && (h.away + 1) / (h.peers + 1) > 0.2;
export type LeaveNote = { left?: number | null; peers: number; away: number };
/** Under a leave in the list: what speaks against it, or the days that are left. */
export function leaveText(m: Mine, n: LeaveNote | undefined, today: string) {
  const [, from, , d] = (m.title ?? '').split('|'), out: string[] = [];
  if (from < today) out.push(tx('has already begun'));
  if (n?.left !== null && n?.left !== undefined) out.push(n.left <= 0 ? tx('no leave left') : n.left < Number(d) ? tx('only {n} days of leave left', { n: fmtNum(n.left, 1) }) : tx('{n} days of leave left', { n: fmtNum(n.left, 1) }));
  if (n && crowded(n)) out.push(tx('{a} of {n} others away', { a: n.away, n: n.peers }));
  return out.join(' · ');
}
/** Leaves that can be ticked together: enough days left, not begun, few others away. */
export function leaveIsPlain(m: Mine, n: LeaveNote | undefined, today: string) {
  const [, from, , d] = (m.title ?? '').split('|');
  return !!n && from >= today && !crowded(n) && (n.left === null || n.left === undefined || n.left >= Number(d));
}
export const money = (v: number | null | undefined, cur?: string | null) => (v === null || v === undefined ? '' : `${fmtMoney(v)} ${cur ?? ''}`.trim());
