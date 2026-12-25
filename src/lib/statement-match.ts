// What an open line of the bank may be (0166): a rule of ours, an open invoice, one entry, several entries together, or an entry whose digits changed places.
import { dayDiff } from './claims';
import { plain } from './statement';

export type OpenLine = { id: string; on_day: string; text: string; amount: number; currency: string; account: string };
export type OpenEntry = { id: string; journal_id: string; number: string; on_day: string; text: string | null; amount: number; party: string | null; source_table: string | null; source_id: string | null; account: string };
export type OpenInvoice = { id: string; number: string; party_id: string; party: string; currency: string; open: number; due: string };
export type Rule = { id: string; words: string; side: 'in' | 'out' | null; account_id: string; party_id: string | null; says: string | null };
export type Guess =
  | { k: 'rule'; rule: Rule } | { k: 'invoice'; invoice: OpenInvoice; more: number } | { k: 'entry'; entry: OpenEntry } | { k: 'group'; entries: OpenEntry[] }
  | { k: 'near'; entry: OpenEntry; apart: number; swapped: boolean } | { k: 'none' };
const same = (a: number, b: number) => Math.abs(a - b) < 0.005, cents = (v: number) => Math.round(v * 100);
/** The first word of a name long enough to be told apart in the text of the bank. */
export const named = (text: string, party: string | null) => { const w = plain(party).split(' ').find((x) => x.length > 2); return !!w && ` ${plain(text)} `.includes(` ${w} `); };
export const ruleFor = (l: Pick<OpenLine, 'text' | 'amount'>, rules: Rule[]) => rules.filter((r) => plain(l.text).includes(plain(r.words)) && (!r.side || (r.side === 'in') === l.amount > 0)).sort((a, b) => b.words.length - a.words.length)[0];
/** Two digits that changed places leave a difference that nine divides. The oldest trick of the trade. */
export const swapped = (a: number, b: number) => { const x = String(Math.abs(cents(a))), y = String(Math.abs(cents(b))); return a !== b && x.length === y.length && [...x].sort().join('') === [...y].sort().join('') && [...x].filter((c, i) => c !== y[i]).length === 2; };

/** Two to four entries that together make the amount, nearest days first. Only among entries of the same direction and few enough to look through. */
export function together(l: OpenLine, entries: OpenEntry[], span = 12): OpenEntry[] | null {
  const pool = entries.filter((e) => Math.abs(dayDiff(l.on_day, e.on_day)) <= span && Math.sign(e.amount) === Math.sign(l.amount) && Math.abs(e.amount) < Math.abs(l.amount)).sort((a, b) => Math.abs(dayDiff(l.on_day, a.on_day)) - Math.abs(dayDiff(l.on_day, b.on_day))).slice(0, 24);
  const goal = cents(Math.abs(l.amount)), v = pool.map((e) => cents(Math.abs(e.amount)));
  const find = (from: number, left: number, n: number): number[] | null => {
    for (let i = from; i < v.length; i++) {
      if (v[i] === left && n === 1) return [i];
      if (n > 1 && v[i] < left) { const r = find(i + 1, left - v[i], n - 1); if (r) return [i, ...r]; }
    }
    return null;
  };
  for (const n of [2, 3, 4]) { const r = find(0, goal, n); if (r) return r.map((i) => pool[i]); }
  // everything of one day in one order, also when a correction runs the other way
  const days = new Map<string, OpenEntry[]>();
  for (const e of entries) if (Math.abs(dayDiff(l.on_day, e.on_day)) <= span) days.set(e.on_day, [...(days.get(e.on_day) ?? []), e]);
  return Array.from(days.values()).find((d) => d.length > 1 && same(d.reduce((a, e) => a + e.amount, 0), l.amount)) ?? null;
}

export function guess(l: OpenLine, x: { entries: OpenEntry[]; invoices: OpenInvoice[]; rules: Rule[] }): Guess {
  const rule = ruleFor(l, x.rules);
  if (rule) return { k: 'rule', rule };
  const mine = x.entries.filter((e) => e.account === l.account), exact = mine.filter((e) => same(e.amount, l.amount) && Math.abs(dayDiff(l.on_day, e.on_day)) <= 60);
  const entry = exact.length === 1 ? exact[0] : exact.find((e) => named(l.text, e.party));
  if (entry) return { k: 'entry', entry };
  if (l.amount > 0) {
    const inv = x.invoices.filter((i) => i.currency === l.currency && same(i.open, l.amount)), by = inv.filter((i) => named(l.text, i.party)), hit = (by.length ? by : inv.length === 1 ? inv : []).sort((a, b) => a.due.localeCompare(b.due));
    if (hit.length) return { k: 'invoice', invoice: hit[0], more: hit.length - 1 };
  }
  const group = together(l, mine);
  if (group) return { k: 'group', entries: group };
  const near = mine.filter((e) => Math.sign(e.amount) === Math.sign(l.amount) && Math.abs(dayDiff(l.on_day, e.on_day)) <= 15).map((e) => ({ e, apart: Math.abs(e.amount - l.amount), swap: swapped(e.amount, l.amount) })).filter((n) => n.swap || named(l.text, n.e.party) && n.apart <= Math.abs(l.amount) * 0.2).sort((a, b) => Number(b.swap) - Number(a.swap) || a.apart - b.apart)[0];
  return near ? { k: 'near', entry: near.e, apart: near.apart, swapped: near.swap } : { k: 'none' };
}
