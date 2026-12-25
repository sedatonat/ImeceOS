import type { Item } from './cash-weeks';
import { addDays, dayDiff } from './claims';
import { L, tx } from './tx';

// Joint ventures (0165): pure calculations, no I/O.

export type Venture = { id: string; project_id: string; name: string; form: 'joint' | 'consortium'; currency: string; signed_on: string | null; call_days: number; late_pct: number | null; both_over: number | null; both_for: string | null; quiet_days: number | null; split_rule: string | null; owner_id: string | null; closed_on: string | null; note: string | null };
export type Partner = { id: string; venture_id: string; sort: number; name: string; share: number; ours: boolean; lead: boolean; does: string | null; person: string | null; contact: string | null };
export type Call = { id: string; venture_id: string; number: string; asked_on: string; due_on: string; amount: number; why: string };
export type Part = { call_id: string; partner_id: string; amount: number };
export type MoneyKind = 'cash' | 'machine' | 'people' | 'material' | 'bank' | 'office' | 'out';
export type Money = { id: string; venture_id: string; partner_id: string; on_day: string; kind: MoneyKind; amount: number; call_id: string | null; what: string | null; agreed_on: string | null; created_by: string | null };
export type Matter = { id: string; venture_id: string; number: string; title: string; why: string | null; amount: number | null; asked_on: string; needed_on: string | null; state: 'open' | 'agreed' | 'refused' | 'dropped'; settled_on: string | null; result: string | null; created_by: string | null };
export type Vote = { matter_id: string; partner_id: string; vote: 'yes' | 'no'; on_day: string; silent: boolean; person: string | null; note: string | null };

export const FORM_NAME: Record<Venture['form'], string> = L({ joint: 'Joint venture: everybody answers for everything', consortium: 'Consortium: each for its own part of the work' });
export const FORM_SHORT: Record<Venture['form'], string> = L({ joint: 'Joint venture', consortium: 'Consortium' });
export const MONEY_NAME: Record<MoneyKind, string> = L({ cash: 'Money', machine: 'Machines and equipment', people: 'Staff', material: 'Material', bank: 'Guarantee letters and bank costs', office: 'Head office', out: 'Money taken out' });
export const GIVEN: MoneyKind[] = ['machine', 'people', 'material', 'bank', 'office'];
export const MATTER_NAME: Record<Matter['state'], string> = L({ open: 'Waits for an answer', agreed: 'Everybody agreed', refused: 'Rejected', dropped: 'Withdrawn' });
export const MATTER_TONE: Record<Matter['state'], 'gold' | 'ok' | 'danger' | 'muted'> = { open: 'gold', agreed: 'ok', refused: 'danger', dropped: 'muted' };

const CENT = 0.005;
/** Money counts at once; machines, staff and letters count once the other partners have accepted the amount. */
export const counts = (m: Money) => m.kind === 'cash' || m.kind === 'out' || !!m.agreed_on;
export const worth = (m: Money) => (m.kind === 'out' ? -m.amount : m.amount);
/** The day on which an entry changes the account: what was accepted later must not change a statement that is already sent. */
export const dayOf = (m: Money) => (m.agreed_on && m.agreed_on > m.on_day ? m.agreed_on : m.on_day);

// ───────────── Cash calls ─────────────
export type Share = { p: Partner; amount: number; paid: number; open: number; late: number; interest: number; lastOn: string | null };
/** What a late payment costs at the yearly rate of the agreement: day by day on what was still open. */
export function interestOf(amount: number, due: string, pays: { on_day: string; amount: number }[], pct: number | null, today: string): number {
  if (!pct) return 0;
  let left = amount, from = due, sum = 0;
  for (const m of [...pays].sort((a, b) => a.on_day.localeCompare(b.on_day))) {
    if (m.on_day > from) { sum += (Math.max(0, left) * dayDiff(from, m.on_day) * pct) / 36500; from = m.on_day; }
    left -= m.amount;
  }
  if (left > CENT && today > from) sum += (left * dayDiff(from, today) * pct) / 36500;
  return Math.round(sum * 100) / 100;
}
export function sharesOf(c: Call, partners: Partner[], parts: Part[], moves: Money[], pct: number | null, today: string): Share[] {
  return partners.flatMap((p) => {
    const part = parts.find((x) => x.call_id === c.id && x.partner_id === p.id);
    if (!part) return [];
    const pays = moves.filter((m) => m.call_id === c.id && m.partner_id === p.id), paid = pays.reduce((a, m) => a + m.amount, 0), open = Math.max(0, part.amount - paid), last = pays.reduce<string | null>((a, m) => (!a || m.on_day > a ? m.on_day : a), null);
    return [{ p, amount: part.amount, paid, open: open < CENT ? 0 : open, late: open > CENT && today > c.due_on ? dayDiff(c.due_on, today) : 0, interest: interestOf(part.amount, c.due_on, pays, pct, today), lastOn: last }];
  });
}
export type CallState = 'paid' | 'late' | 'open';
export const callState = (list: Share[]): CallState => (list.every((s) => !s.open) ? 'paid' : list.some((s) => s.late) ? 'late' : 'open');
export const CALL_NAME: Record<CallState, string> = L({ paid: 'Paid by everybody', late: 'Late', open: 'Open' });
export const CALL_TONE: Record<CallState, 'ok' | 'danger' | 'info'> = { paid: 'ok', late: 'danger', open: 'info' };

// ───────────── Where every partner stands ─────────────
export type Stand = { p: Partner; cash: number; given: number; waiting: number; out: number; net: number; should: number; diff: number; open: number; late: number; interest: number };
export type Level = { from: Partner; to: Partner; amount: number };
export type Account = { rows: Stand[]; total: number; level: Level[] };
/** Every partner should have given his share of all that was given. Whoever gave less owes the difference to those who gave more. */
export function accountOf(v: Venture, partners: Partner[], moves: Money[], calls: Call[], parts: Part[], today: string): Account {
  const mine = [...partners].sort((a, b) => a.sort - b.sort), due = calls.map((c) => sharesOf(c, mine, parts, moves, v.late_pct, today));
  const rows = mine.map((p): Stand => {
    const own = moves.filter((m) => m.partner_id === p.id), sum = (f: (m: Money) => boolean) => own.reduce((a, m) => a + (f(m) ? m.amount : 0), 0), part = due.flat().filter((s) => s.p.id === p.id);
    const cash = sum((m) => m.kind === 'cash'), given = sum((m) => GIVEN.includes(m.kind) && counts(m)), out = sum((m) => m.kind === 'out');
    return { p, cash, given, out, waiting: sum((m) => !counts(m)), net: cash + given - out, should: 0, diff: 0, open: part.reduce((a, s) => a + s.open, 0), late: part.reduce((a, s) => a + (s.late ? s.open : 0), 0), interest: part.reduce((a, s) => a + s.interest, 0) };
  });
  const total = rows.reduce((a, r) => a + r.net, 0);
  for (const r of rows) { r.should = Math.round(total * r.p.share) / 100; r.diff = Math.round((r.net - r.should) * 100) / 100; }
  return { rows, total, level: levelOf(rows) };
}
/** The fewest payments that bring everybody back to his share. */
export function levelOf(rows: Pick<Stand, 'p' | 'diff'>[]): Level[] {
  const less = rows.filter((r) => r.diff < -1).map((r) => ({ p: r.p, n: -r.diff })).sort((a, b) => b.n - a.n), more = rows.filter((r) => r.diff > 1).map((r) => ({ p: r.p, n: r.diff })).sort((a, b) => b.n - a.n), out: Level[] = [];
  for (const l of less) for (const m of more) {
    const n = Math.min(l.n, m.n);
    if (n <= 1) continue;
    out.push({ from: l.p, to: m.p, amount: Math.round(n * 100) / 100 });
    l.n -= n; m.n -= n;
  }
  return out;
}

// ───────────── What the project needs next ─────────────
export type Need = { coming: number; going: number; short: number; on: string | null; low: string | null };
/** Money in and out of the project up to a day, starting from nothing: how deep it goes below zero, and when it first does. What was already asked of the partners is in it. */
export function needOf(items: Item[], project: string, cur: string, until: string): Need {
  const days = new Map<string, number>(), out: Need = { coming: 0, going: 0, short: 0, on: null, low: null };
  for (const x of items) {
    if (x.project_id !== project || x.currency !== cur || x.held || x.plan_on > until) continue;
    if (x.amount > 0) out.coming += x.amount; else out.going -= x.amount;
    days.set(x.plan_on, (days.get(x.plan_on) ?? 0) + x.amount);
  }
  let run = 0;
  for (const [day, n] of [...days].sort((a, b) => a[0].localeCompare(b[0]))) {
    run += n;
    if (run < -0.5 && !out.on) out.on = day;
    if (-run > out.short) { out.short = -run; out.low = day; }
  }
  return out;
}
/** An amount somebody would ask for: two leading digits and a zero or five after them. */
export function roundUp(n: number): number {
  if (n <= 0) return 0;
  const step = Math.pow(10, Math.floor(Math.log10(n))) / 20;
  return Math.ceil(n / step - 1e-9) * step;
}

// ───────────── The agreement ─────────────
/** What a venture agreement should say and this one does not, with what happens because of it. */
export function gapsOf(v: Venture): string[] {
  return [
    v.both_over === null && !v.both_for && tx('Nothing says which decisions need every partner: one of them can bind the others.'),
    !v.split_rule && tx('Nothing says who decides when the partners disagree: the work can stand still.'),
    v.quiet_days === null && tx('Nothing says how long a partner may take to answer.'),
    v.late_pct === null && tx('A partner who pays late pays nothing for it.'),
  ].filter((x): x is string => !!x);
}
/** Does this amount need every partner? */
export const needsAll = (v: Venture, amount: number | null) => v.both_over !== null && amount !== null && amount >= v.both_over;

// ───────────── Decisions ─────────────
export type Answer = { p: Partner; vote: Vote | null };
export type Asked = { m: Matter; answers: Answer[]; waits: Partner[]; no: Partner[]; quiet: string | null; quietIn: number | null; days: number | null; late: boolean; age: number };
export function askedOf(m: Matter, v: Venture, partners: Partner[], votes: Vote[], today: string): Asked {
  const answers = [...partners].sort((a, b) => a.sort - b.sort).map((p) => ({ p, vote: votes.find((x) => x.matter_id === m.id && x.partner_id === p.id) ?? null })), waits = answers.filter((a) => !a.vote).map((a) => a.p), no = answers.filter((a) => a.vote?.vote === 'no').map((a) => a.p);
  const open = m.state === 'open', quiet = open && waits.length && v.quiet_days !== null ? addDays(m.asked_on, v.quiet_days) : null, days = open && m.needed_on ? dayDiff(today, m.needed_on) : null;
  return { m, answers, waits: open ? waits : [], no, quiet, quietIn: quiet ? dayDiff(today, quiet) : null, days, late: days !== null && days < 0, age: dayDiff(m.asked_on, m.settled_on ?? today) };
}
/** One sentence: who has to move, and by when. */
export function nextOf(a: Asked): string {
  if (a.m.state !== 'open') return MATTER_NAME[a.m.state];
  if (a.no.length) return tx('{who} said no: talk about it, or settle it by the rule of the agreement.', { who: a.no.map((p) => p.name).join(', ') });
  if (!a.waits.length) return tx('Every partner has answered: take an answer back, or settle it.');
  const who = a.waits.map((p) => p.name).join(', ');
  if (a.quietIn !== null && a.quietIn < 0) return tx('No answer from {who}. By the agreement this counts as a yes.', { who });
  return a.waits.length === 1 && a.waits[0].ours ? tx('Our own answer is missing.') : tx('Waits for the answer of {who}.', { who });
}
export const byNeed = (a: Asked, b: Asked) => (a.m.needed_on ?? '9999').localeCompare(b.m.needed_on ?? '9999') || a.m.asked_on.localeCompare(b.m.asked_on) || a.m.number.localeCompare(b.m.number);

// ───────────── Statement of one partner ─────────────
export type Line = { id: string; on: string; kind: MoneyKind; what: string | null; call: string | null; amount: number; run: number };
export type Statement = { opening: number; lines: Line[]; closing: number; waiting: Money[]; calls: { c: Call; s: Share }[] };
/** The account of one partner in one month, as it is sent to him: opening, every entry, closing, and what is still open on the last day. */
export function statementOf(p: Partner, v: Venture, moves: Money[], calls: Call[], parts: Part[], month: string, today: string): Statement {
  const from = `${month}-01`, next = addDays(from, 32).slice(0, 8) + '01', last = addDays(next, -1), end = last > today ? today : last, own = moves.filter((m) => m.partner_id === p.id), upto = own.filter((m) => m.on_day <= end);
  const done = own.filter((m) => counts(m) && dayOf(m) <= end).sort((a, b) => dayOf(a).localeCompare(dayOf(b)) || a.id.localeCompare(b.id)), opening = done.filter((m) => dayOf(m) < from).reduce((a, m) => a + worth(m), 0);
  let run = opening;
  const lines = done.filter((m) => dayOf(m) >= from).map((m) => { run += worth(m); return { id: m.id, on: dayOf(m), kind: m.kind, what: m.what, call: calls.find((c) => c.id === m.call_id)?.number ?? null, amount: worth(m), run }; });
  return {
    opening, lines, closing: run, waiting: upto.filter((m) => GIVEN.includes(m.kind) && (!m.agreed_on || m.agreed_on > end)).sort((a, b) => a.on_day.localeCompare(b.on_day) || a.id.localeCompare(b.id)),
    calls: calls.filter((c) => c.asked_on <= end).flatMap((c) => sharesOf(c, [p], parts, moves.filter((m) => m.on_day <= end), v.late_pct, end).filter((s) => s.open || (s.lastOn ?? '') >= from).map((s) => ({ c, s }))).sort((a, b) => a.c.due_on.localeCompare(b.c.due_on) || a.c.number.localeCompare(b.c.number)),
  };
}
export const monthsBack = (today: string, n: number) => Array.from({ length: n }, (_, i) => { const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)) - 1 - i; return `${y + Math.floor(m / 12)}-${String(((m % 12) + 12) % 12 + 1).padStart(2, '0')}`; });
