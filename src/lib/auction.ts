// Words and small sums of an auction, for the page of the firm and for the console of the auction manager.
// What counts is decided in the database (0190, 0191); nothing here gives or refuses a bid.
import { fmtNum, pctText } from './format';
import { money, unitMoney, type Engine, type Phase } from './supplier';
import { L, tx } from './tx';

export type Kind = 'sealed' | 'sealed_rounds' | 'two_envelope' | 'english_price' | 'english_rank' | 'english_beat' | 'traffic_light' | 'dutch' | 'japanese' | 'vickrey' | 'knockout' | 'two_stage' | 'open_sealed' | 'turns' | 'rate' | 'criteria' | 'yankee' | 'brazil' | 'package' | 'sale';
/** `rare`: a kind for a special case. The setup shows these below the usual ones. */
export const KINDS: { key: Kind; name: string; text: string; when: string; engine: Engine; levels: number[]; level: number; rare?: boolean }[] = L([
  { key: 'english_rank', name: 'English, rank only', text: 'Firms lower their price again and again. Each sees its own place, not the prices of the others.', when: 'The usual choice: at least three firms and a clear specification.', engine: 'english', levels: [0, 1, 2, 3, 4, 5, 6, 7], level: 2 },
  { key: 'english_price', name: 'English, best price open', text: 'Firms lower their price again and again and see the best price.', when: 'Standard goods, where the price is the only difference.', engine: 'english', levels: [5, 6, 7], level: 5 },
  { key: 'english_beat', name: 'English, beat the best', text: 'A new bid counts only if it is lower than the best price.', when: 'Many firms and little time: every bid moves the price.', engine: 'english', levels: [1, 2, 3, 4, 5, 6, 7], level: 5 },
  { key: 'traffic_light', name: 'Traffic light', text: 'Each firm sees only green, yellow or red.', when: 'Few firms, or firms that know each other well.', engine: 'english', levels: [1], level: 1 },
  { key: 'dutch', name: 'Dutch, rising price', text: 'The price starts low and rises. The first firm that accepts gets the order.', when: 'One clear order that has to be placed within minutes.', engine: 'dutch', levels: [0], level: 0 },
  { key: 'japanese', name: 'Japanese, falling price', text: 'The price falls step by step. Whoever does not confirm is out.', when: 'Two or more strong firms, and you want to know how low each can go.', engine: 'japanese', levels: [0, 3], level: 0 },
  { key: 'sealed', name: 'Sealed bid, one round', text: 'Each firm gives one last price. Nobody sees anything before the end.', when: 'Few firms, or a price the others should not learn about.', engine: 'sealed', levels: [0], level: 0 },
  { key: 'sealed_rounds', name: 'Sealed bid, several rounds', text: 'Closed prices in rounds. Between the rounds each firm learns where it stands.', when: 'Complex work, where firms need time to calculate.', engine: 'sealed', levels: [0, 1, 2, 3, 4, 5, 6], level: 2 },
  { key: 'two_envelope', name: 'Two envelopes', text: 'The technical part is evaluated first. Only firms that pass get their price opened.', when: 'The technical solution differs from firm to firm.', engine: 'sealed', levels: [0], level: 0 },
  { key: 'vickrey', name: 'Vickrey, second price', text: 'One closed price each. The lowest wins and is paid the second lowest price.', when: 'You want the real lowest price of each firm in one round.', engine: 'sealed', levels: [0], level: 0, rare: true },
  { key: 'knockout', name: 'Elimination', text: 'Only the firms with the lowest first prices take part. The others are out at the start.', when: 'Many firms quoted and only the best ones should compete.', engine: 'english', levels: [0, 1, 2, 3, 4, 5, 6, 7], level: 2, rare: true },
  { key: 'two_stage', name: 'English, then Dutch', text: 'An English auction first. Then the best firms see a price that rises from below the best price; the first one that accepts gets the order.', when: 'Six or more firms, and you think the best ones can still go lower.', engine: 'english', levels: [0, 1, 2, 3, 4, 5, 6, 7], level: 2, rare: true },
  { key: 'open_sealed', name: 'Open, then closed', text: 'The open part ends at a moment nobody knows. Then the best firm and those close to it give one last closed price.', when: 'Firms wait for the last second to bid.', engine: 'english', levels: [0, 1, 2, 3, 4, 5, 6, 7], level: 5, rare: true },
  { key: 'turns', name: 'Rounds in turn', text: 'A few rounds in which the firms bid one after the other. The firm with the lowest price speaks last.', when: 'Few firms and a calm race: everybody has time to think and to answer.', engine: 'turns', levels: [2, 3, 4, 5, 6, 7], level: 6, rare: true },
  { key: 'rate', name: 'Discount on a list', text: 'You give the list prices. The firms compete with their discount on them, and every item gets the same discount.', when: 'Many small items with known prices: unit price lists, spare parts, frame agreements.', engine: 'english', levels: [0, 1, 2, 3, 4, 5, 6, 7], level: 2, rare: true },
  { key: 'criteria', name: 'Price and terms', text: 'Payment days, delivery time and warranty count besides the price. You say what each is worth in percent.', when: 'The cheapest offer is not always the best one: a late delivery or a payment in advance costs you money.', engine: 'english', levels: [0, 1, 2, 3, 4, 5, 6, 7], level: 2, rare: true },
  { key: 'yankee', name: 'Yankee, shared quantity', text: 'The unit price rises by itself. Each firm takes as much as it can supply at the price of the moment, until the whole quantity is placed.', when: 'A large quantity that one firm alone cannot or should not supply.', engine: 'yankee', levels: [0], level: 0, rare: true },
  { key: 'brazil', name: 'Brazilian, quantity by price', text: 'The unit price falls by itself. In every round the firms write how much they can supply at that price, as long as they cover the need together.', when: 'You need one price for a large quantity from several firms: cement, steel, fuel, transport.', engine: 'brazil', levels: [0, 3], level: 0, rare: true },
  { key: 'package', name: 'Package bids', text: 'Besides its single prices a firm may give a lower price for several items together. The system finds the cheapest combination.', when: 'Items that are cheaper together: one truck, one site, one production run.', engine: 'sealed', levels: [0], level: 0, rare: true },
  { key: 'sale', name: 'Sales auction', text: 'You sell and the firms buy. Every new price has to be higher than the best one, and the highest wins.', when: 'Scrap, surplus material and used equipment.', engine: 'english', levels: [1, 2, 3, 4, 5, 6, 7], level: 5, rare: true },
]);
/** The price comes from the clock; the firm only answers it. */
export const byClock = (e: Engine) => e === 'dutch' || e === 'japanese' || e === 'yankee' || e === 'brazil';
/** The firm answers with a quantity, and an item can be split between firms. */
export const byQty = (e: Engine) => e === 'yankee' || e === 'brazil';
export const kindOf = (k: string) => KINDS.find((x) => x.key === k) ?? KINDS[0];
export const engineOf = (k: string): Engine => kindOf(k).engine;
/** What a firm sees, in words. In a Dutch or Japanese auction the price comes by itself, so the eight levels do not fit. */
export const levelName = (kind: Kind, n: number) => (engineOf(kind) === 'japanese' || engineOf(kind) === 'brazil' ? (n ? tx('How many firms are still in') : tx('Only the price')) : engineOf(kind) === 'dutch' || engineOf(kind) === 'yankee' ? tx('Only the price') : kind === 'traffic_light' ? tx('Green, yellow or red') : LEVELS[n]?.[0] ?? '');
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

export type Bid = { /** the how-manieth price of this firm in the auction */ id: number; at: string; amount?: number; by: 'start' | 'firm' | 'auto' | 'buyer'; stage: number; taken_back?: 'yes' | 'asked'; terms?: Terms; qty?: number };
/** Several criteria: what an offer promises besides the price. Days, days, months. */
export type TermKey = 'pay' | 'lead' | 'warranty';
export type Terms = Partial<Record<TermKey, number>>;
export type Criteria = Partial<Record<TermKey, { ref: number; pct: number; cap: number }>>;
export type Package = { items: string[]; amount: number; at: string; won: boolean };
export type Item = {
  id: string; no: number; name: string; lines: string[]; start?: number; last?: number; units?: Record<string, number>; bids?: Bid[]; max?: number; lead?: boolean; light?: 'green' | 'yellow' | 'red'; place?: number; firms?: number; gap?: number;
  /** rate auction: the list price of the item, in the firm's currency */ list?: number; /** Vickrey: what the winner is paid */ pay?: number; best?: number; first?: number; all?: { amount: number; mine: boolean }[]; history?: { at: string; amount: number }[]; target_met?: boolean; won?: boolean; auto?: number;
  price?: number; by?: number; step?: number; next_in?: number; over?: boolean; last_step?: boolean; inside?: number; confirmed?: boolean; still_in?: boolean;
  /** several criteria: the terms of the last offer, and what it is worth with them */ terms?: Terms; value?: number;
  /** quantities: what is needed, what is still free (Yankee), what this firm has taken or offers, the most it may write, what it got in the end */ need?: number; unit?: string; left?: number; mine?: number; cap?: number; share?: { qty: number; unit_price: number };
};
export type Rules = { duration_s: number; ext_window_s: number; ext_s: number; ext_max: number; ext_count: number; step_kind: 'pct' | 'amount'; step: number; big_drop: number; interval_s: number; round: number; rounds: number; until_none: boolean; proxies: boolean; /** elimination: so many firms take part; two stages: so many go on */ keep?: number; depth?: number; near?: number; random_s?: number; final_s?: number; gap_s?: number; note?: string; criteria?: Criteria };
/** What a firm knows about its auction (sp_auction). */
export type Live = {
  id: string; number: string; kind: Kind; engine: Engine; scope: 'total' | 'line' | 'lot'; phase: Phase; now: string; starts_at: string; ends_at?: string; ended_at?: string; left?: number; looking: boolean; currency: string; weight?: number;
  state: 'in' | 'out'; out_note?: string; /** the buyer gave up the result */ given_up?: boolean; /** the second stage, and the number of the first */ stage?: number; parent?: string; /** a second stage follows, and this firm is not in it */ next?: { number: string; starts_at: string };
  /** rounds in turn: whose turn it is. `wait`: seconds until this firm's turn; nothing once it has spoken in the round */ turn?: { round: number; mine: boolean; next_in?: number; wait?: number; n: number; pos?: number; my_pos?: number; over: boolean }; accepted_at?: string; level: number; due: boolean; rules: Rules; manager?: string; end_note?: string; items: Item[];
  /** package bids of this firm */ packages?: Package[];
  /** the last reason the manager wrote for a pause or for more time */ said?: { what: 'paused' | 'longer'; note: string; seconds?: number; at: string };
};
export type BidAnswer = { state: 'ok' | 'ask' | 'no'; why?: string; max?: number; price?: number; pct?: number; no?: number; qty?: number };

/** "45 seconds", "3 minutes", "1 hour 30 minutes". */
export function span(s: number): string {
  if (s < 120 && s % 60 !== 0) return tx('{n} seconds', { n: s });
  const m = Math.round(s / 60), h = Math.floor(m / 60);
  return h ? [tx('{n} hours', { n: h }), m % 60 ? tx('{n} minutes', { n: m % 60 }) : ''].filter(Boolean).join(' ') : tx('{n} minutes', { n: m });
}

/** The rules in the words of the firm, before it accepts them and during the auction. */
export function ruleTexts(a: Pick<Live, 'kind' | 'engine' | 'rules' | 'currency' | 'items' | 'weight'> & Partial<Pick<Live, 'stage' | 'parent'>>): string[] {
  const r = a.rules, step = r.step_kind === 'pct' ? pctText(fmtNum(r.step)) : money(r.step, a.currency), by = a.items.length === 1 && a.items[0].by ? unitMoney(a.items[0].by, a.currency) : '', t = span(r.interval_s), out: string[] = [];
  if (a.stage === 2 && a.parent) out.push(tx('This is the second stage of the auction {no}.', { no: a.parent }));
  if (a.kind === 'rate') out.push(tx('You bid with a discount on the list prices of the buyer. Every item gets the same discount.'), tx('Nobody may be above the list price.'));
  if (a.kind === 'knockout' && r.keep) out.push(tx('Only the {n} firms with the lowest first prices take part.', { n: r.keep }));
  if (a.kind === 'criteria' && r.criteria) out.push(...criteriaTexts(r.criteria), tx('The offer with the lowest value wins. You are paid the price you wrote, not the value.'));
  if (a.kind === 'sale') out.push(tx('The buyer of this page sells, and you buy. The highest price wins.'));
  if (a.engine === 'english') {
    out.push(a.kind === 'sale' ? (r.step > 0 ? tx('A new price must be at least {p} higher than the best price.', { p: step }) : tx('A new price must be higher than the best price.')) : a.kind === 'criteria' ? tx('A new offer must be worth at least {p} less than your last one. Better terms count as much as a lower price.', { p: step }) : a.kind === 'english_beat' ? tx('A new price must be at least {p} lower than the best price.', { p: step }) : r.step > 0 ? tx('A new price must be at least {p} lower than your last one.', { p: step }) : tx('A new price must be lower than your last one.'));
    if (r.ext_max > 0) out.push(tx('A bid in the last {a} adds {b}, at most {n} times.', { a: span(r.ext_window_s), b: span(r.ext_s), n: r.ext_max }));
    out.push(tx('At the same price, whoever came first is ahead.'));
    if (a.kind === 'traffic_light') out.push(tx('Green: you are ahead. Yellow: you are close. Red: you are far away.'));
    if (a.kind === 'two_stage') out.push(tx('After the end the best {n} firms go on to a second stage, {t} later.', { n: r.keep ?? 3, t: span(r.gap_s ?? 120) }), tx('There the price starts {p} below the best price and rises every {t}. The first firm that accepts gets the order.', { p: pctText(fmtNum(r.depth ?? 10)), t }), tx('If nobody accepts, the best price of the first stage wins.'));
    if (a.kind === 'open_sealed') out.push(tx('The open part ends at a moment nobody knows, at most {t} after the time on the clock.', { t: span(r.random_s ?? 600) }), tx('Then the firm with the best price and the firms within {p} of it, {n} firms at least, give one last closed price. They have {t} for it.', { p: pctText(fmtNum(r.near ?? 10)), n: r.keep ?? 3, t: span(r.final_s ?? 300) }));
  } else if (a.engine === 'turns') {
    out.push(tx('There are {n} rounds. In each one the firms bid one after the other, each within {t}.', { n: r.rounds, t }), tx('The firm with the highest price goes first, the one with the lowest price last.'), r.step > 0 ? tx('A new price must be at least {p} lower than your last one.', { p: step }) : tx('A new price must be lower than your last one.'),
      tx('You may let a turn pass. Your last price stays valid.'), tx('At the same price, whoever came first is ahead.'));
  } else if (a.engine === 'sealed') {
    out.push(tx('Nobody sees your price before the end, not even the buyer.'), tx('Until the end you can replace your price. The last one counts.'), r.rounds > 1 ? tx('It may not be higher than your price of the round before.') : tx('It may not be higher than your price from the RFQ.'));
    if (r.rounds > 1) out.push(tx('There are {n} rounds. Your last price stays valid if you give no new one.', { n: r.rounds }));
    if (a.kind === 'vickrey') out.push(tx('The lowest price wins. The winner is paid the second lowest price, so your real lowest price is your best bid.'));
    if (a.kind === 'package') out.push(tx('Besides the single prices you may give a lower price for several items together.'), tx('The system looks for the cheapest combination of all prices. A package wins as a whole or not at all.'));
    if (a.kind === 'two_envelope') out.push(tx('Only the prices of firms that pass the technical evaluation are opened.'));
  } else if (a.engine === 'yankee') out.push(by ? tx('The unit price rises by {m} every {t}.', { m: by, t }) : tx('The unit price rises every {t}.', { t }), tx('Take as much as you can supply at the price of the moment. What you take is binding and keeps its price.'), tx('You may take more later, as long as something is left.'), tx('An item ends when its whole quantity is placed.'));
  else if (a.engine === 'brazil') out.push(by ? tx('The unit price falls by {m} every {t}.', { m: by, t }) : tx('The unit price falls every {t}.', { t }), tx('In every round write how much you can supply at that price. It may not be more than in the round before.'), tx('Whoever does not answer in time is out.'), tx('An item ends when the firms no longer cover the whole quantity. Then the last price that covered it counts for everybody.'), tx('The firms that stayed longest come first, then those that answered earlier.'));
  else if (a.engine === 'dutch') out.push(by ? tx('The price rises by {m} every {t}.', { m: by, t }) : tx('The price rises every {t}.', { t }), tx('The first firm that accepts gets the order.'));
  else out.push(by ? tx('The price falls by {m} every {t}.', { m: by, t }) : tx('The price falls every {t}.', { t }), tx('Whoever does not confirm in time is out.'), r.until_none ? tx('It goes on until nobody confirms. The lowest confirmed price wins.') : tx('The last firm that confirms gets the order.'));
  if (a.weight) out.push(tx('To compare firms, your price is multiplied by {w}.', { w: fmtNum(a.weight, 4) }));
  return [...out, tx('The result is binding. There is no negotiation afterwards.'), tx('The names of the other firms are never shown.')];
}

/** What each criterion is worth, one line each. */
export const TERMS: Record<TermKey, { name: string; unit: string }> = L({ pay: { name: 'Payment', unit: 'days' }, lead: { name: 'Delivery', unit: 'days' }, warranty: { name: 'Warranty', unit: 'months' } }, true);
const TERM_KEYS: TermKey[] = ['pay', 'lead', 'warranty'], PER: Record<TermKey, number> = { pay: 30, lead: 7, warranty: 12 };
export const termKeys = (c?: Criteria): TermKey[] => TERM_KEYS.filter((k) => c?.[k]);
export const criteriaTexts = (c: Criteria): string[] => termKeys(c).map((k) => { const x = c[k]!, v = { n: x.ref, p: pctText(fmtNum(x.pct)), m: x.cap };
  return k === 'pay' ? (x.cap > x.ref ? tx('Payment: {n} days are usual. Every 30 days longer count as {p} cheaper, up to {m} days; shorter counts as dearer.', v) : tx('Payment: {n} days are usual. Every 30 days shorter count as {p} dearer.', v))
    : k === 'lead' ? (x.cap < x.ref ? tx('Delivery: {n} days are usual. Every 7 days earlier count as {p} cheaper, down to {m} days; later counts as dearer.', v) : tx('Delivery: {n} days are usual. Every 7 days later count as {p} dearer.', v))
    : x.cap > x.ref ? tx('Warranty: {n} months are usual. Every 12 months more count as {p} cheaper, up to {m} months; less counts as dearer.', v) : tx('Warranty: {n} months are usual. Every 12 months less count as {p} dearer.', v); });
/** The same sum as rfq_terms_factor() in the database: price times this is what is compared. */
export function termsFactor(c: Criteria, t: Terms): number {
  let f = 1;
  for (const k of termKeys(c)) { const x = c[k]!, v = t[k] ?? x.ref, d = (k === 'lead' ? Math.max(v, x.cap) : Math.min(v, x.cap)) - x.ref; f += ((k === 'lead' ? 1 : -1) * x.pct * d) / PER[k] / 100; }
  return Math.round(Math.min(Math.max(f, 0.5), 2) * 1e6) / 1e6;
}
export const termsText = (t?: Terms): string => TERM_KEYS.filter((k) => t?.[k] != null).map((k) => `${TERMS[k].name} ${t![k]} ${TERMS[k].unit}`).join(' · ');

/** Rate auction: the discount on the list price in percent with two decimals (`up`: never less than the real one), and the price of a discount. */
export const rateOf = (amount: number | null | undefined, list: number | null | undefined, up = false) => (amount == null || !list ? null : (up ? Math.ceil((1 - amount / list) * 1e4 - 1e-6) : Math.round((1 - amount / list) * 1e4)) / 100);
export const byRate = (rate: number, list: number) => Math.round(list * (1 - rate / 100) * 100) / 100;

/** Why the firm is out. The database keeps a word for its own reasons, otherwise it is what the manager wrote. */
export const outText = (note?: string) => (note === 'round' ? tx('Your firm was not chosen for the next round.') : note === 'technical' ? tx('Your offer did not pass the technical evaluation.') : note === 'no_rate' ? tx('There is no exchange rate for your currency.') : note === 'knockout' ? tx('Your first price was not among the lowest ones, so your firm does not take part in this auction.') : note || tx('Your firm no longer takes part in this auction.'));

/** What the auction manager lets the firm see, in the largest letters of the page. */
export function standing(a: Live, i: Item): { label: string; big: string; text: string; num?: boolean; tone?: 'ok' | 'warn' | 'danger' } {
  const m = (v?: number) => money(v, a.currency), met = i.target_met ? ` ${tx('The target of the buyer is reached.')}` : '', up = a.kind === 'sale', own = i.value ?? i.last, diff = i.best != null && own != null && !i.lead ? (up ? tx('You are {m} below it.', { m: m(Math.round((i.best - own) * 100) / 100) }) : tx('You are {m} above it.', { m: m(Math.round((own - i.best) * 100) / 100) })) : tx('It is yours.');
  if (a.state === 'out') return { label: tx('Your standing'), big: tx('Out'), text: outText(a.out_note) };
  // A closed price is hidden from the buyer who looks at this page, the bid itself is not.
  if (i.last == null && !i.bids?.length) return { label: tx('Your standing'), big: tx('No price yet'), text: tx('Give your first price.') };
  // Closed rounds: the place belongs to the round before, the running one is hidden from everybody.
  const since = a.engine === 'sealed' && (a.phase === 'live' || a.phase === 'paused') ? ` · ${a.rules.round > 1 ? tx('after round {n}', { n: a.rules.round - 1 }) : tx('by the prices of the RFQ')}` : '';
  if (i.light) return { label: tx('Your light'), big: { green: tx('Green'), yellow: tx('Yellow'), red: tx('Red') }[i.light], text: { green: tx('You are ahead.'), yellow: tx('You are close.'), red: tx('You are far away.') }[i.light] + met, tone: ({ green: 'ok', yellow: 'warn', red: 'danger' } as const)[i.light] };
  if (i.place != null) return { label: tx('Your place') + since, big: `${i.place}.`, num: true, tone: i.place === 1 ? 'ok' : undefined, text: (i.best != null && a.level === 6 ? tx('Best price {m}', { m: m(i.best) }) : i.gap != null ? tx('{m} to the next place', { m: m(i.gap) }) : i.firms ? tx('of {n} firms', { n: i.firms }) : i.place === 1 ? tx('You are ahead.') : tx('Others are ahead of you.')) + met };
  if (i.best != null) return { label: (a.kind === 'criteria' ? tx('Best value') : tx('Best price')) + since, big: m(i.best), text: diff + met, tone: i.lead ? 'ok' : undefined };
  if (i.lead != null) return { label: tx('Your standing') + since, big: i.lead ? tx('Ahead') : tx('Not ahead'), text: (up ? (i.lead ? tx('Nobody is higher than you.') : tx('Somebody is higher than you.')) : i.lead ? tx('Nobody is lower than you.') : tx('Somebody is lower than you.')) + met, tone: i.lead ? 'ok' : undefined };
  return a.engine === 'sealed' ? { label: tx('Your standing'), big: tx('Closed'), text: a.rules.rounds > 1 ? tx('You learn it after the round.') : tx('You learn it at the end.') } : { label: tx('Your standing'), big: tx('Not shown'), text: tx('The auction manager can show it at any time.') };
}

/** What the manager wrote when the auction was paused or got more time. */
export const reasonText = (x: NonNullable<Live['said']>) => `${x.what === 'paused' ? tx('The auction is paused:') : tx('{t} more time:', { t: span(x.seconds ?? 0) })} ${x.note}`;

/** Why a bid was not taken. */
export function refusal(r: BidAnswer, cur: string, unit = ''): string {
  const n = `${fmtNum(r.max ?? 0, 4)} ${unit}`.trim();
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
    case 'terms': return tx('Fill in every term with a whole number.');
    case 'low': return tx('You have to offer at least {m}.', { m: money(r.max, cur) });
    case 'lead_up': return r.max ? tx('The best price has changed. You have to offer at least {m}.', { m: money(r.max, cur) }) : tx('Your price must be higher than the best price.');
    case 'qty': return tx('Enter a quantity.');
    case 'much': return tx('There are only {n} left.', { n });
    case 'more': return tx('You can write at most {n}, as in the round before.', { n });
    case 'few': return tx('Choose at least two items for a package.');
    case 'single': return tx('Give a single price for each of these items first.');
    case 'package': return tx('A package has to be cheaper than its single prices: at most {m}.', { m: money(r.max, cur) });
    case 'many': return tx('You can give at most 20 packages.');
    case 'turn': return tx('It is not your turn now.');
    default: return tx('Enter your price.');
  }
}

/** A round figure a little below the last price: {p} percent down, rounded to a sum people would write. */
export function ready(last: number, percent: number, max?: number): number {
  const v = last * (1 - percent / 100), unit = 5 * 10 ** (Math.floor(Math.log10(Math.max(v, 0.01))) - 3), n = Math.floor(v / unit + 1e-9) * unit;
  return Math.max(0.01, Math.floor(Math.min(n, max ?? n) * 100 + 1e-6) / 100);
}
/** The bid of the firm is checked here only to say at once what the database would say. */
export function checkBid(v: number | null, i: Pick<Item, 'last' | 'max'>, rules: Pick<Rules, 'big_drop'>, cur: string, up = false): { ok: boolean; tone: '' | 'danger' | 'warn'; text: string; sure: boolean } {
  if (up) {   // a sale: `max` is the least that has to be offered
    const least = i.max != null ? tx('You have to offer at least {m}.', { m: money(i.max, cur) }) : tx('Enter your price.');
    if (v === null) return { ok: false, tone: '', text: least, sure: false };
    if (Number.isNaN(v) || v <= 0) return { ok: false, tone: 'danger', text: tx('This is not a price.'), sure: false };
    if (i.max != null && v < i.max - 1e-9) return { ok: false, tone: 'danger', text: least, sure: false };
    const from = i.max ?? i.last, p = from ? (v / from - 1) * 100 : 0;
    return from && p > rules.big_drop ? { ok: true, tone: 'warn', text: tx('That is {p} more than needed. Check the figure.', { p: pctText(fmtNum(Math.round(p * 10) / 10, 1)) }), sure: true } : { ok: true, tone: '', text: i.last == null ? tx('This is your first price.') : tx('{m} more than your last price.', { m: money(Math.round((v - i.last) * 100) / 100, cur) }), sure: false };
  }
  if (v === null) return { ok: false, tone: '', text: i.max != null ? tx('You can offer at most {m}.', { m: money(i.max, cur) }) : tx('Enter your price.'), sure: false };
  if (Number.isNaN(v) || v <= 0) return { ok: false, tone: 'danger', text: tx('This is not a price.'), sure: false };
  if (i.max != null && v > i.max + 1e-9) return { ok: false, tone: 'danger', text: tx('You can offer at most {m}.', { m: money(i.max, cur) }), sure: false };
  if (i.last == null) return { ok: true, tone: '', text: tx('This is your first price.'), sure: false };
  const d = (1 - v / i.last) * 100, p = pctText(fmtNum(Math.round(d * 10) / 10, 1));
  if (d > rules.big_drop) return { ok: true, tone: 'warn', text: tx('That is {p} below your last price. Check the figure.', { p }), sure: true };
  return { ok: true, tone: '', text: d > 0 ? tx('{p} below your last price ({m} less).', { p, m: money(Math.round((i.last - v) * 100) / 100, cur) }) : tx('The same as your last price.'), sure: false };
}
