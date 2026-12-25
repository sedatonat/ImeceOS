import { addDays, dayDiff } from './claims';
import { parseMoney } from './number';
import { low, readDay, readTable } from './paste';
import { monthsLater } from './property';
import { L } from './tx';

// Financing (0162): pure calculations, no I/O.

export type UseKind = 'guarantee' | 'loan' | 'letter' | 'lease';
export type LimitKind = 'all' | UseKind;
export const USE_KINDS: UseKind[] = ['guarantee', 'loan', 'letter', 'lease'];
export const LIMIT_NAME: Record<LimitKind, string> = L({ all: 'Everything together', guarantee: 'Letters of guarantee', loan: 'Bank loans', letter: 'Letters of credit', lease: 'Leasing' });
export type PlanKind = 'equal' | 'principal' | 'interest' | 'end' | 'own';
export const PLAN_NAME: Record<PlanKind, string> = L({ equal: 'Equal instalments', principal: 'Equal principal, less interest each time', interest: 'Interest only, the loan at the end', end: 'Everything at the end', own: 'The table of the bank' });
export const PER = L({ month: 'a month', year: 'a year' }) as Record<string, string>;
export type LoanStatus = 'offer' | 'refused' | 'active' | 'closed';
export type LetterStatus = 'asked' | 'open' | 'closed' | 'cancelled';
export const LETTER_STATUS: Record<LetterStatus, string> = L({ asked: 'Asked of the bank', open: 'Open', closed: 'Closed', cancelled: 'Cancelled' });

export type Bank = { id: string; name: string; kind: 'bank' | 'lessor'; contact: string | null; phone: string | null; note: string | null; is_active: boolean };
export type Limit = { id: string; bank_id: string; kind: LimitKind; currency: string; amount: number; valid_until: string | null; note: string | null };
export type Use = { bank_id: string | null; bank: string | null; kind: UseKind; currency: string; amount: number; items: number };
export type Need = { id: string; title: string; project_id: string | null; currency: string; amount: number; needed_on: string | null; note: string | null; closed_on: string | null; decided_by: string | null };
export type Loan = {
  id: string; bank_id: string; need_id: string | null; kind: 'loan' | 'lease'; title: string; number: string | null; project_id: string | null; currency: string; amount: number; rate: number; rate_per: 'month' | 'year'; floating: boolean; plan: PlanKind; every: number;
  months: number; grace: number; tax_pct: number; fee: number; start_on: string; money_on: string | null; cash_account_id: string | null; account: string; status: LoanStatus; closed_on: string | null; collateral: string | null; note: string | null; journal_id: string | null;
};
export type Due = { due_on: string; principal: number; interest: number; tax: number; fee: number };
export type DueRow = Due & { id: string; loan_id: string; no: number; paid_on: string | null; cash_account_id: string | null; invoice_id: string | null; journal_id: string | null };
export type Letter = {
  id: string; bank_id: string; number: string | null; po_id: string | null; vendor_id: string | null; project_id: string | null; goods: string | null; currency: string; amount: number; over_pct: number; opened_on: string | null; ship_by: string | null; valid_until: string | null; present_days: number;
  pay_days: number; papers: string | null; status: LetterStatus; note: string | null;
};
export type Draw = { id: string; letter_id: string; docs_on: string; amount: number; pay_on: string; invoice_id: string | null; remark: string | null; paid_on: string | null; cash_account_id: string | null; payment_id: string | null };
/** Changes an amount from one currency into another at today's rate; null when a rate is missing. */
export type Fx = (amount: number, from: string, to: string) => number | null;

const cents = (v: number) => Math.round(v * 100) / 100;
export const whole = (d: Due) => cents(d.principal + d.interest + d.tax + d.fee);

// ── What a loan costs ──
export type Terms = { amount: number; rate: number; rate_per: 'month' | 'year'; plan: PlanKind; every: number; months: number; grace: number; tax_pct: number; start_on: string };
/** The payment table of a loan. With equal instalments the tax on the interest is inside the instalment. Whatever rounding leaves over goes into the last payment, so the principal always adds up. */
export function planOf(t: Terms): Due[] {
  if (!(t.amount > 0) || !(t.months > 0) || !t.start_on) return [];
  const every = t.plan === 'end' ? t.months : Math.min(t.every, t.months), n = Math.ceil(t.months / every), month = t.rate / 100 / (t.rate_per === 'year' ? 12 : 1), tax = t.tax_pct / 100;
  const free = t.plan === 'interest' ? n - 1 : Math.min(n - 1, Math.floor(t.grace / every)), paying = n - free, g = month * every * (1 + tax), same = g > 0 ? (t.amount * g) / (1 - (1 + g) ** -paying) : t.amount / paying;
  let left = t.amount;
  return Array.from({ length: n }, (_, i) => {
    const at = Math.min((i + 1) * every, t.months), interest = cents(left * month * (at - i * every));
    const principal = i === n - 1 ? left : i < free ? 0 : Math.min(left, cents(t.plan === 'principal' ? t.amount / paying : same - left * g));
    left = cents(left - principal);
    return { due_on: monthsLater(t.start_on, at), principal, interest, tax: cents(interest * tax), fee: 0 };
  });
}
/** Everything that is paid above the money itself. */
export const costOf = (dues: Due[], fee: number) => cents(fee + dues.reduce((a, d) => a + d.interest + d.tax + d.fee, 0));
/** What the money costs in a year with everything in it, in percent: the rate at which all payments together are worth what came into the account. This is the number to compare two offers by. */
export function yearlyCost(got: number, start: string, dues: Due[]): number | null {
  const flows = dues.map((d) => ({ t: dayDiff(start, d.due_on) / 365, v: whole(d) }));
  if (!(got > 0) || !flows.length || flows.some((f) => f.t < 0)) return null;
  const over = (r: number) => flows.reduce((a, f) => a + f.v / (1 + r) ** f.t, 0) - got;
  let lo = -0.99, hi = 1;
  while (over(hi) > 0) { hi *= 2; if (hi > 1e6) return null; }
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (over(mid) > 0) lo = mid; else hi = mid; }
  return Math.round(((lo + hi) / 2) * 1e4) / 100;
}
/** How much dearer the second currency may become in a year before its loan costs as much as the first one, in percent. */
export const evenRise = (own: number, foreign: number) => Math.round((((1 + own / 100) / (1 + foreign / 100)) - 1) * 1000) / 10;

const TITLES: [keyof Due | 'total', RegExp][] = [['due_on', /vade|tarih|date|due|day/], ['principal', /anapara|ana para|principal|capital/], ['interest', /faiz|kâr|kar pay|interest|profit/], ['tax', /bsmv|vergi|kkdf|kdv|tax/], ['fee', /masraf|komisyon|fee|commission/], ['total', /taksit tutar|toplam|total|instal/]];
/** The payment table copied from the bank's paper or web page. Without a title row the columns are: day, principal, interest, tax. */
export function readDues(text: string): { dues: Due[]; skipped: number } {
  const { head, titled, lines } = readTable(text.includes('\t') || text.includes(';') ? text : text.replace(/ {2,}/g, '\t'), TITLES), dues: Due[] = [];
  let skipped = 0;
  for (const cells of lines) {
    const day = cells.map(readDay).find(Boolean), r: Due = { due_on: day ?? '', principal: 0, interest: 0, tax: 0, fee: 0 };
    if (!day || low(cells.join(' ')).some((x) => /^\W*(toplam|total)\b/.test(x))) { skipped++; continue; }
    if (titled) cells.forEach((c, i) => { const k = head[i]; if (k && k !== 'due_on' && k !== 'total') r[k] = cents(r[k] + (parseMoney(c) ?? 0)); });
    else { const at = cells.findIndex((c) => readDay(c) === day), nums = cells.slice(at + 1).map((c) => parseMoney(c)); [r.principal, r.interest, r.tax, r.fee] = [0, 1, 2, 3].map((i) => nums[i] ?? 0) as [number, number, number, number]; }
    if (whole(r) > 0) dues.push(r); else skipped++;
  }
  return { dues: dues.sort((a, b) => a.due_on.localeCompare(b.due_on)), skipped };
}

// ── Limits ──
export type Room = { kind: LimitKind; limit: number | null; currency: string; used: number; free: number | null; items: number; until: string | null; capped: boolean };
/** What one bank allows and how much of it is used, in the currency of the limit. What is free of one kind is never more than what is free of the whole (`capped`). */
export function roomOf(limits: Limit[], uses: Use[], fx: Fx): Room[] {
  const sum = (list: Use[], cur: string) => list.reduce((a, u) => a + (fx(u.amount, u.currency, cur) ?? 0), 0), n = (list: Use[]) => list.reduce((a, u) => a + u.items, 0);
  const all = limits.find((l) => l.kind === 'all'), rest = all ? all.amount - sum(uses, all.currency) : null, out: Room[] = [];
  if (all) out.push({ kind: 'all', limit: all.amount, currency: all.currency, used: sum(uses, all.currency), free: rest, items: n(uses), until: all.valid_until, capped: false });
  for (const kind of USE_KINDS) {
    const l = limits.find((x) => x.kind === kind), mine = uses.filter((u) => u.kind === kind), cur = l?.currency ?? all?.currency ?? mine[0]?.currency ?? 'TRY';
    if (!l && !mine.length) continue;
    const used = sum(mine, cur), own = l ? l.amount - used : null, cap = rest === null ? null : fx(rest, all!.currency, cur);
    out.push({ kind, limit: l?.amount ?? null, currency: cur, used, free: own === null ? cap : cap === null ? own : Math.min(own, cap), items: n(mine), until: l?.valid_until ?? all?.valid_until ?? null, capped: own !== null && cap !== null && cap < own - 0.5 });
  }
  return out;
}
export const TIGHT = 10;
/** over: more is used than allowed · tight: less than a tenth is left · open: nobody entered a limit. */
export const roomState = (r: Room): 'over' | 'tight' | 'ok' | 'open' => (r.limit === null ? 'open' : r.free! < -0.5 ? 'over' : r.free! < (r.limit * TIGHT) / 100 ? 'tight' : 'ok');
/** What a bank can still give of one kind; without a limit for the kind, what is left of the whole. Null: this bank gives none of it. */
export function freeFor(kind: UseKind, limits: Limit[], uses: Use[], fx: Fx): { free: number; currency: string; until: string | null } | null {
  const r = roomOf(limits, uses, fx), x = r.find((y) => y.kind === kind && y.limit !== null) ?? (limits.some((l) => l.kind !== 'all') ? undefined : r.find((y) => y.kind === 'all'));
  return x ? { free: x.free!, currency: x.currency, until: x.until } : null;
}

// ── Loans over time ──
export type LoanState = { left: number; paid: number; n: number; next: DueRow | null; late: DueRow[]; rest: number };
export function loanState(dues: DueRow[], today: string): LoanState {
  const list = [...dues].sort((a, b) => a.no - b.no), open = list.filter((d) => !d.paid_on && !d.invoice_id);
  return { left: cents(list.filter((d) => !d.paid_on).reduce((a, d) => a + d.principal, 0)), paid: list.length - list.filter((d) => !d.paid_on).length, n: list.length, next: open[0] ?? null, late: open.filter((d) => d.due_on < today), rest: cents(open.reduce((a, d) => a + whole(d), 0)) };
}
/** The next twelve months of payments in one currency; what is late already stands in the first month. */
export function yearOf(dues: Due[], today: string): { months: { month: string; principal: number; cost: number }[]; later: number } {
  const first = `${today.slice(0, 7)}-01`, months = Array.from({ length: 12 }, (_, i) => ({ month: monthsLater(first, i), principal: 0, cost: 0 }));
  let later = 0;
  for (const d of dues) { const m = d.due_on < first ? months[0] : months.find((x) => x.month.slice(0, 7) === d.due_on.slice(0, 7)); if (m) { m.principal += d.principal; m.cost += d.interest + d.tax + d.fee; } else later += whole(d); }
  return { months, later };
}

// ── Letters of credit ──
export type LetterStep = 'ask' | 'ship' | 'late' | 'present' | 'pay' | 'close' | 'done';
export const LETTER_STEP: Record<LetterStep, string> = L({ ask: 'Waiting for the bank', ship: 'Goods have to leave', late: 'The last day of shipment has passed', present: 'Documents have to reach the bank', pay: 'The bank takes the money', close: 'Can be closed', done: 'Finished' });
/** What happens next with a letter of credit, and until when. */
export function letterStep(c: Letter, draws: Draw[], today: string): { step: LetterStep; on: string | null; left: number } {
  const mine = draws.filter((d) => d.letter_id === c.id), used = cents(mine.reduce((a, d) => a + d.amount, 0)), left = cents(Math.max(0, c.amount - used)), unpaid = mine.filter((d) => !d.paid_on).map((d) => d.pay_on).sort();
  if (c.status === 'closed' || c.status === 'cancelled') return { step: 'done', on: null, left: 0 };
  if (c.status === 'asked') return { step: 'ask', on: c.ship_by, left };
  if (unpaid.length) return { step: 'pay', on: unpaid[0], left };
  if (left < c.amount * 0.01 || (c.valid_until && c.valid_until < today)) return { step: 'close', on: c.valid_until, left };
  if (c.ship_by && c.ship_by < today) return addDays(c.ship_by, c.present_days) >= today && !mine.length ? { step: 'present', on: [addDays(c.ship_by, c.present_days), c.valid_until ?? '9999'].sort()[0], left } : { step: 'late', on: c.ship_by, left };
  return { step: 'ship', on: c.ship_by ?? c.valid_until, left };
}
