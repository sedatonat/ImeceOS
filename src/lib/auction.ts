// Words and small sums of an auction, for the page of the firm and for the console of the auction manager.
// What counts is decided in the database (0190); nothing here gives or refuses a bid.
import { fmtNum, pctText } from './format';
import { money, type Engine, type Phase } from './supplier';
import { L, tx } from './tx';

export type Kind = 'sealed' | 'sealed_rounds' | 'two_envelope' | 'english_price' | 'english_rank' | 'english_beat' | 'traffic_light' | 'dutch' | 'japanese';
export const KINDS: { key: Kind; name: string; text: string; when: string; engine: Engine; levels: number[]; level: number }[] = L([
  { key: 'english_rank', name: 'English, rank only', text: 'Firms lower their price again and again. Each sees its own place, not the prices of the others.', when: 'The usual choice: at least three firms and a clear specification.', engine: 'english', levels: [0, 1, 2, 3, 4, 5, 6, 7], level: 2 },
  { key: 'english_price', name: 'English, best price open', text: 'Firms lower their price again and again and see the best price.', when: 'Standard goods, where the price is the only difference.', engine: 'english', levels: [5, 6, 7], level: 5 },
  { key: 'english_beat', name: 'English, beat the best', text: 'A new bid counts only if it is lower than the best price.', when: 'Many firms and little time: every bid moves the price.', engine: 'english', levels: [1, 2, 3, 4, 5, 6, 7], level: 5 },
  { key: 'traffic_light', name: 'Traffic light', text: 'Each firm sees only green, yellow or red.', when: 'Few firms, or firms that know each other well.', engine: 'english', levels: [1], level: 1 },
  { key: 'dutch', name: 'Dutch, rising price', text: 'The price starts low and rises. The first firm that accepts gets the order.', when: 'One clear order that has to be placed within minutes.', engine: 'dutch', levels: [0], level: 0 },
  { key: 'japanese', name: 'Japanese, falling price', text: 'The price falls step by step. Whoever does not confirm is out.', when: 'Two or more strong firms, and you want to know how low each can go.', engine: 'japanese', levels: [0, 3], level: 0 },
  { key: 'sealed', name: 'Sealed bid, one round', text: 'Each firm gives one last price. Nobody sees anything before the end.', when: 'Few firms, or a price the others should not learn about.', engine: 'sealed', levels: [0], level: 0 },
  { key: 'sealed_rounds', name: 'Sealed bid, several rounds', text: 'Closed prices in rounds. Between the rounds each firm learns where it stands.', when: 'Complex work, where firms need time to calculate.', engine: 'sealed', levels: [0, 1, 2, 3, 4, 5, 6], level: 2 },
  { key: 'two_envelope', name: 'Two envelopes', text: 'The technical part is evaluated first. Only firms that pass get their price opened.', when: 'The technical solution differs from firm to firm.', engine: 'sealed', levels: [0], level: 0 },
]);
export const kindOf = (k: string) => KINDS.find((x) => x.key === k) ?? KINDS[0];
export const LEVELS: [string, string][] = L([
  ['Only its own price', 'The firm knows nothing about the others.'],
  ['Leading or not', 'The firm sees whether it leads.'],
  ['Its own place', 'The firm sees its place, for example 2nd.'],
  ['Place and number of firms', 'The firm sees its place and how many take part.'],
  ['Distance to the next place', 'The firm also sees how much it must come down to move up.'],
  ['Best price', 'The firm sees the best price, not its place.'],
  ['Best price and place', 'The firm sees the best price and its own place.'],
  ['All prices without names', 'The firm sees every price, but no name.'],
]);
export const SCOPES: [string, string, string][] = L([
  ['total', 'For the total', 'One price for everything. One firm gets the order.'], ['line', 'Item by item', 'Each item has its own price and its own winner.'], ['lot', 'In lots', 'You put items together. Each lot has its own winner.'],
]);

export type Bid = { id: number; at: string; amount?: number; by: 'start' | 'firm' | 'auto' | 'buyer'; stage: number; taken_back?: 'yes' | 'asked' };
export type Item = {
  id: string; no: number; name: string; lines: string[]; start?: number; last?: number; units?: Record<string, number>; bids?: Bid[]; max?: number; lead?: boolean; light?: 'green' | 'yellow' | 'red'; place?: number; firms?: number; gap?: number;
  best?: number; first?: number; all?: { amount: number; mine: boolean }[]; history?: { at: string; amount: number }[]; target_met?: boolean; won?: boolean; auto?: number;
  price?: number; by?: number; step?: number; next_in?: number; over?: boolean; last_step?: boolean; inside?: number; confirmed?: boolean; still_in?: boolean;
};
export type Rules = { duration_s: number; ext_window_s: number; ext_s: number; ext_max: number; ext_count: number; step_kind: 'pct' | 'amount'; step: number; big_drop: number; interval_s: number; round: number; rounds: number; until_none: boolean; proxies: boolean; note?: string };
/** What a firm knows about its auction (sp_auction). */
export type Live = {
  id: string; number: string; kind: Kind; engine: Engine; scope: 'total' | 'line' | 'lot'; phase: Phase; now: string; starts_at: string; ends_at?: string; ended_at?: string; left?: number; looking: boolean; currency: string; weight?: number;
  state: 'in' | 'out'; out_note?: string; accepted_at?: string; level: number; due: boolean; rules: Rules; manager?: string; end_note?: string; items: Item[];
};
export type BidAnswer = { state: 'ok' | 'ask' | 'no'; why?: string; max?: number; price?: number; pct?: number; no?: number };

/** "45 seconds", "3 minutes", "1 hour 30 minutes". */
export function span(s: number): string {
  if (s < 120 && s % 60 !== 0) return tx('{n} seconds', { n: s });
  const m = Math.round(s / 60), h = Math.floor(m / 60);
  return h ? [tx('{n} hours', { n: h }), m % 60 ? tx('{n} minutes', { n: m % 60 }) : ''].filter(Boolean).join(' ') : tx('{n} minutes', { n: m });
}

/** The rules in the words of the firm, before it accepts them and during the auction. */
export function ruleTexts(a: Pick<Live, 'kind' | 'engine' | 'rules' | 'currency' | 'items' | 'weight'>): string[] {
  const r = a.rules, step = r.step_kind === 'pct' ? pctText(fmtNum(r.step)) : money(r.step, a.currency), by = a.items.length === 1 && a.items[0].by ? money(a.items[0].by, a.currency) : '', t = span(r.interval_s), out: string[] = [];
  if (a.engine === 'english') {
    out.push(a.kind === 'english_beat' ? tx('A new price must be at least {p} lower than the best price.', { p: step }) : r.step > 0 ? tx('A new price must be at least {p} lower than your last one.', { p: step }) : tx('A new price must be lower than your last one.'));
    if (r.ext_max > 0) out.push(tx('A bid in the last {a} adds {b}, at most {n} times.', { a: span(r.ext_window_s), b: span(r.ext_s), n: r.ext_max }));
    out.push(tx('At the same price, whoever came first is ahead.'));
    if (a.kind === 'traffic_light') out.push(tx('Green: you are ahead. Yellow: you are close. Red: you are far away.'));
  } else if (a.engine === 'sealed') {
    out.push(tx('Nobody sees your price before the end, not even the buyer.'), tx('Until the end you can replace your price. The last one counts.'), r.rounds > 1 ? tx('It may not be higher than your price of the round before.') : tx('It may not be higher than your price from the RFQ.'));
    if (r.rounds > 1) out.push(tx('There are {n} rounds. Your last price stays valid if you give no new one.', { n: r.rounds }));
    if (a.kind === 'two_envelope') out.push(tx('Only the prices of firms that pass the technical evaluation are opened.'));
  } else if (a.engine === 'dutch') out.push(by ? tx('The price rises by {m} every {t}.', { m: by, t }) : tx('The price rises every {t}.', { t }), tx('The first firm that accepts gets the order.'));
  else out.push(by ? tx('The price falls by {m} every {t}.', { m: by, t }) : tx('The price falls every {t}.', { t }), tx('Whoever does not confirm in time is out.'), r.until_none ? tx('It goes on until nobody confirms. The lowest confirmed price wins.') : tx('The last firm that confirms gets the order.'));
  if (a.weight) out.push(tx('To compare firms, your price is multiplied by {w}.', { w: fmtNum(a.weight, 4) }));
  return [...out, tx('The result is binding. There is no negotiation afterwards.'), tx('The names of the other firms are never shown.')];
}

/** Why a bid was not taken. */
export function refusal(r: BidAnswer, cur: string): string {
  switch (r.why) {
    case 'soon': return tx('The auction has not started yet.');
    case 'paused': return tx('The auction is paused. Your bid was not taken.');
    case 'closing': case 'ended': return tx('The time was up. Your bid was not taken.');
    case 'between': return tx('The next round has not started yet.');
    case 'out': return tx('Your firm no longer takes part in this auction.');
    case 'accept': return tx('Accept the auction rules first.');
    case 'line': return tx('The price of item {n} is missing.', { n: r.no });
    case 'lead': return r.max ? tx('The best price has changed. You can offer at most {m}.', { m: money(r.max, cur) }) : tx('Your price must be lower than the best price.');
    case 'high': return tx('You can offer at most {m}.', { m: money(r.max, cur) });
    case 'over': return tx('Another firm was faster. This item is gone.');
    case 'price': return tx('The price has changed to {m}. Look again and accept it if you want.', { m: money(r.price, cur) });
    case 'round': return tx('This round is over. The price is now {m}.', { m: money(r.price, cur) });
    case 'left': return tx('You did not confirm an earlier round, so you are out.');
    default: return tx('Enter your price.');
  }
}

/** A round figure a little below the last price: {p} percent down, rounded to a sum people would write. */
export function ready(last: number, percent: number, max?: number): number {
  const v = last * (1 - percent / 100), unit = 5 * 10 ** (Math.floor(Math.log10(Math.max(v, 0.01))) - 3), n = Math.floor(v / unit + 1e-9) * unit;
  return Math.max(0.01, Math.floor(Math.min(n, max ?? n) * 100 + 1e-6) / 100);
}
/** The bid of the firm is checked here only to say at once what the database would say. */
export function checkBid(v: number | null, i: Pick<Item, 'last' | 'max'>, rules: Pick<Rules, 'big_drop'>, cur: string): { ok: boolean; tone: '' | 'danger' | 'warn'; text: string; sure: boolean } {
  if (v === null) return { ok: false, tone: '', text: i.max != null ? tx('You can offer at most {m}.', { m: money(i.max, cur) }) : tx('Enter your price.'), sure: false };
  if (Number.isNaN(v) || v <= 0) return { ok: false, tone: 'danger', text: tx('This is not a price.'), sure: false };
  if (i.max != null && v > i.max + 1e-9) return { ok: false, tone: 'danger', text: tx('You can offer at most {m}.', { m: money(i.max, cur) }), sure: false };
  if (i.last == null) return { ok: true, tone: '', text: tx('This is your first price.'), sure: false };
  const d = (1 - v / i.last) * 100, p = pctText(fmtNum(Math.round(d * 10) / 10, 1));
  if (d > rules.big_drop) return { ok: true, tone: 'warn', text: tx('That is {p} below your last price. Check the figure.', { p }), sure: true };
  return { ok: true, tone: '', text: d > 0 ? tx('{p} below your last price ({m} less).', { p, m: money(Math.round((i.last - v) * 100) / 100, cur) }) : tx('The same as your last price.'), sure: false };
}
