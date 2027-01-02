// The console of the auction manager: what rfq_auction_board() answers and what the page works out from it. Every decision is made in the database (0190).
import { fmtNum, pctText } from './format';
import { byClock, byQty, criteriaTexts, kindOf, levelName, span, termsText, type Criteria, type Kind, type Terms } from './auction';
import { lower, money, unitMoney, type Engine, type Phase } from './supplier';
import { tx } from './tx';

export type Scope = 'total' | 'line' | 'lot';
export type AuctionRow = {
  id: string; rfq_id: string; no: number; number: string; kind: Kind; scope: Scope; status: string; manager: string | null; currency: string; note: string | null; starts_at: string | null; duration_s: number; ends_at: string | null; paused_at: string | null;
  ext_window_s: number; ext_s: number; ext_max: number; ext_count: number; step_kind: 'pct' | 'amount'; step: number; big_drop: number; interval_s: number; rounds: number; round: number; until_none: boolean; level: number; target_level: number | null; yellow: number; proxies: boolean; keep: number | null; parent_id: string | null; gap_s: number; depth: number | null; near: number | null; random_s: number | null; final_s: number | null; criteria?: Criteria | null;
  asked_at: string | null; approved_at: string | null; reminded_at: string | null; ended_at: string | null; end_note: string | null; result_round: number | null; give_up_asked_at: string | null; give_up_note: string | null; given_up_at: string | null;
};
export type BoardItem = { id: string; no: number; name: string; lines: string[]; /** rate auction: the list price of one unit of each line */ list?: Record<string, number>; start?: number; step?: number; limit?: number; target?: number; winner?: string; win_score?: number; /** Vickrey: the second lowest price, which is paid */ pay?: number; first_best?: number; k?: number; price?: number; next_in?: number; over?: boolean; inside?: number;
  /** quantities: what is needed, what is taken or offered now, and who supplies how much in the end (prices of one unit) */ need?: number; taken?: number; shares?: { vendor: string; qty: number; price: number; unit_price: number }[] };
export type Stand = { bid: number; amount: number; score: number; place: number; at: string; by: string; stage: number; terms?: Terms; qty?: number };
export type AuctionFirm = {
  vendor: string; name: string; sample?: boolean; tech?: string; currency?: string; rate: number; weight: number; state: 'in' | 'out'; out_note?: string; accepted_at?: string; seen_at?: string; inside: boolean; people: number; left_at?: string;
  items?: Record<string, Stand>; /** the RFQ price per item, before the start */ first?: Record<string, number>; /** closed rounds: has put in a price for the running round */ gave?: boolean;
};
export type BoardBid = { id: number; item: string; vendor: string; at: string; stage: number; amount?: number; score?: number; by: 'start' | 'firm' | 'auto' | 'buyer'; note?: string; terms?: Terms; qty?: number };
export type BoardPackage = { vendor: string; items?: string[]; amount?: number; score?: number; won: boolean };
export type Strike = { bid: number; vendor: string; item: string; reason: string; asked_at: string; accepted: boolean | null };
export type LogRow = { id: number; at: string; what: string; vendor?: string; item?: string; who?: string; data: Record<string, any> };
export type AuctionBoard = {
  auction: AuctionRow; engine: Engine; phase: 'draft' | 'waiting' | Phase; now: string; left: number | null; rfq: { number: string; title: string; status: string; project_id: string | null }; due: boolean; /** closed prices exist that nobody may see yet */ hidden: boolean;
  /** rounds in turn: whose turn it is, and the order of the round */ turn?: { round: number; pos?: number; n: number; vendor?: string; next_in?: number; over: boolean; order: string[] };
  /** the first stage of this one */ parent?: string; /** the second stage that follows */ next?: { id: string; number: string; starts_at: string; status: string };
  /** this person runs it */ mine: boolean; manager: string | null; items: BoardItem[]; firms: AuctionFirm[]; bids: BoardBid[]; strikes: Strike[]; log: LogRow[]; /** package bids; closed until the end */ packages?: BoardPackage[];
};
/** Who won an item: one firm, or those who share it. */
export const winnersOf = (i: BoardItem): string[] => i.shares?.map((s) => s.vendor) ?? (i.winner ? [i.winner] : []);
/** What the winners get for an item. */
const worth = (i: BoardItem) => (i.shares ? i.shares.reduce((t, s) => t + s.qty * s.price, 0) : undefined);

/** Firms keep their colour for the whole auction. The first eight by RFQ price get one of their own, the rest share a grey. */
const COLOURS = ['#1f6fb2', '#b5532a', '#159a80', '#c48a00', '#a0559b', '#4c8a1e', '#5b4fc4', '#c2417a'], GREY = '#7c8681';
export function colours(b: Pick<AuctionBoard, 'firms' | 'bids'>): Map<string, string> {
  const first = new Map<string, number>();
  for (const x of b.bids) if (x.by === 'start' && x.score != null) first.set(x.vendor, (first.get(x.vendor) ?? 0) + x.score);
  const order = [...b.firms].sort((x, y) => (first.get(x.vendor) ?? Infinity) - (first.get(y.vendor) ?? Infinity) || x.name.localeCompare(y.name) || x.vendor.localeCompare(y.vendor));
  return new Map(order.map((f, i) => [f.vendor, COLOURS[i] ?? GREY]));
}

/** The page asks only for what is new. Closed prices that have been opened, and a new round, need everything again. */
export const stale = (a: AuctionBoard, b: AuctionBoard) => a.auction.id !== b.auction.id || a.auction.status !== b.auction.status || a.auction.round !== b.auction.round || a.hidden !== b.hidden;
export function merge(a: AuctionBoard, b: AuctionBoard): AuctionBoard {
  const bid = a.bids[a.bids.length - 1]?.id ?? 0, log = a.log[a.log.length - 1]?.id ?? 0, bids = b.bids.filter((x) => x.id > bid), rows = b.log.filter((x) => x.id > log);
  return { ...b, bids: bids.length ? [...a.bids, ...bids] : a.bids, log: rows.length ? [...a.log, ...rows] : a.log };
}

export type Move = BoardBid & { place?: number; /** the price of this firm before */ before?: number };
/** Every bid with the place it brought. Bids that were struck out and firms that were taken out leave the order from that moment on. */
export function moves(b: Pick<AuctionBoard, 'bids' | 'log'> & { auction?: Pick<AuctionRow, 'kind'> }): Move[] {
  const up = b.auction?.kind === 'sale' ? -1 : 1, ahead = (y: BoardBid, x: BoardBid) => up * y.score! < up * x.score! || (y.score === x.score && y.id < x.id);
  type E = { at: number; bid?: BoardBid; log?: LogRow };
  const all = [...b.log.filter((g) => ['struck', 'out', 'back'].includes(g.what)).map((g): E => ({ at: Date.parse(g.at), log: g })), ...b.bids.map((x): E => ({ at: Date.parse(x.at), bid: x }))].sort((x, y) => x.at - y.at || (x.bid?.id ?? 0) - (y.bid?.id ?? 0));
  const own = new Map<string, Map<string, BoardBid[]>>(), out = new Set<string>(), done: Move[] = [];
  for (const e of all) {
    if (e.log) {
      const g = e.log;
      if (g.what === 'struck') { const l = own.get(g.item!)?.get(g.vendor!); if (l) l.splice(0, l.length, ...l.filter((x) => x.id !== g.data.bid)); }
      else if (g.what === 'out') out.add(g.vendor!); else out.delete(g.vendor!);
      continue;
    }
    const x = e.bid!, item = own.get(x.item) ?? own.set(x.item, new Map()).get(x.item)!, l = item.get(x.vendor) ?? item.set(x.vendor, []).get(x.vendor)!, before = l[l.length - 1]?.score;
    l.push(x);
    if (x.score == null || x.qty != null) { done.push({ ...x }); continue; }   // closed, or a quantity: no place
    let place = 1;
    for (const [v, list] of item) { const y = list[list.length - 1]; if (v !== x.vendor && !out.has(v) && y?.score != null && ahead(y, x)) place++; }
    done.push({ ...x, place, before });
  }
  // The RFQ prices were all there before the first bid: their places count among each other.
  const begin = done.filter((x) => x.by === 'start' && x.score != null);
  for (const x of begin) x.place = 1 + begin.filter((y) => y.item === x.item && ahead(y, x)).length;
  return done;
}

/** The prices of each firm over time, for the chart. Struck bids are not drawn. */
export function lines(b: AuctionBoard, item: string, colour: Map<string, string>) {
  const gone = new Set(b.strikes.filter((s) => s.accepted).map((s) => s.bid));
  return b.firms.map((f) => ({ key: f.vendor, name: f.name, color: colour.get(f.vendor) ?? GREY, faint: f.state === 'out', points: b.bids.filter((x) => x.item === item && x.vendor === f.vendor && x.score != null && !gone.has(x.id)).map((x) => [Date.parse(x.at) / 1000, x.score!] as [number, number]) })).filter((l) => l.points.length);
}
/** Dutch and Japanese: the price of an item over time, with the pauses left out of its clock. */
export function clockLine(b: AuctionBoard, i: BoardItem): [number, number][] {
  const a = b.auction, dutch = b.engine === 'dutch' || b.engine === 'yankee', start = Date.parse(a.starts_at!) / 1000, steps = Math.max(0, (i.k ?? 0) - (dutch ? 0 : 1)), stops: [number, number][] = [];
  for (const g of b.log) { const t = Date.parse(g.at) / 1000; if (g.what === 'paused') stops.push([t, Infinity]); else if (g.what === 'resumed' && stops.length) stops[stops.length - 1][1] = t; }
  const wall = (run: number) => { let t = start + run; for (const [from, to] of stops) if (from < t && to < Infinity) t += to - from; return t; };
  return Array.from({ length: Math.min(steps, 2000) + 1 }, (_, n) => [wall(n * a.interval_s), (i.start ?? 0) + (dutch ? n : -n) * (i.step ?? 0)] as [number, number]);
}

export type Sums = { best: number | null; first: number | null; target: number | null; saved: number | null; bids: number; /** items that have a price */ priced: number };
/** The figures on top, for one item or for all together. Only items with a first price count for the gain. */
export function sums(b: AuctionBoard, items: BoardItem[]): Sums {
  const clocked = byClock(b.engine), up = b.auction.kind === 'sale' ? -1 : 1, ids = new Set(items.map((i) => i.id)), best = (i: BoardItem) => byQty(b.engine) ? worth(i) : up < 0 || b.auction.kind === 'package' ? i.win_score ?? leader(b, i.id)?.items![i.id].score : i.pay ?? i.win_score ?? (clocked ? undefined : leader(b, i.id)?.items![i.id].score);
  const rows = items.map((i) => ({ i, v: best(i) })), got = rows.filter((x) => x.v != null), both = got.filter((x) => x.i.first_best != null && (!x.i.shares || x.i.shares.reduce((t, s) => t + s.qty, 0) >= (x.i.need ?? 0) - 1e-6)), add = (l: number[]) => l.reduce((t, x) => t + x, 0);
  return {
    best: got.length ? add(got.map((x) => x.v!)) : null, first: both.length ? add(both.map((x) => x.i.first_best!)) : null, saved: both.length ? add(both.map((x) => up * (x.i.first_best! - x.v!))) : null,
    target: items.length && !byQty(b.engine) && items.every((i) => i.target != null) ? add(items.map((i) => i.target!)) : null, bids: b.bids.filter((x) => x.by !== 'start' && ids.has(x.item)).length, priced: got.length,
  };
}
export const leader = (b: Pick<AuctionBoard, 'firms'>, item: string) => b.firms.find((f) => f.items?.[item]?.place === 1);
/** Firms in the order of an item; those without a price and those that are out come last. */
export const order = (b: Pick<AuctionBoard, 'firms'>, item: string) => [...b.firms].sort((x, y) => (x.state === 'out' ? 1 : 0) - (y.state === 'out' ? 1 : 0) || (x.items?.[item]?.place ?? 999) - (y.items?.[item]?.place ?? 999) || x.name.localeCompare(y.name));

export type Happened = { key: string; at: string; text: string; vendor?: string; tone?: 'bid' | 'warn'; /** the kind of a row of the log */ what?: string };
/** What happened, newest first. */
export function happened(b: AuctionBoard, list: Move[]): Happened[] {
  const name = new Map(b.firms.map((f) => [f.vendor, f.name])), item = new Map(b.items.map((i) => [i.id, i.name])), cur = b.auction.currency, many = b.items.length > 1;
  const bids = list.filter((x) => x.by !== 'start').map((x): Happened => {
    const v = { firm: name.get(x.vendor) ?? '—', q: fmtNum(x.qty ?? 0, 4), u: unitMoney(x.score, cur), m: money(x.score, cur), item: item.get(x.item) ?? '', n: x.place ?? 0 };
    const text = x.score == null ? tx('{firm} put in a closed price', v) : b.engine === 'yankee' ? tx('{firm} took {q} at {u} each', v) : b.engine === 'brazil' ? tx('{firm} offers {q} at {u} each', v) : b.engine === 'dutch' ? tx('{firm} took it for {m}', v) : b.engine === 'japanese' ? tx('{firm} stays in at {m}', v) : tx('{firm} gave {m}, place {n}', v);
    return { key: `b${x.id}`, at: x.at, vendor: x.vendor, tone: 'bid', text: [many ? `${text} (${v.item})` : text, x.by === 'auto' ? tx('by the system') : x.by === 'buyer' ? tx('entered by the buyer') : ''].filter(Boolean).join(' · ') };
  });
  const rows = b.log.map((g): Happened | null => { const text = logText(g, b.auction.kind, name.get(g.vendor ?? '') ?? '', cur, list, item.get(g.item ?? '') ?? ''); return text ? { key: `l${g.id}`, at: g.at, vendor: g.vendor, text, what: g.what, tone: ['paused', 'out', 'strike_asked', 'cancelled', 'give_up_asked', 'given_up', 'refused'].includes(g.what) ? 'warn' : undefined } : null; });
  return [...bids, ...rows.filter((x): x is Happened => !!x)].sort((x, y) => Date.parse(y.at) - Date.parse(x.at) || (y.key[0] === x.key[0] ? +y.key.slice(1) - +x.key.slice(1) : 0));
}
function logText(g: LogRow, kind: Kind, firm: string, cur: string, list: Move[], item: string): string | null {
  const d = g.data, who = g.who || tx('The system'), price = () => money(list.find((x) => x.id === d.bid)?.score, cur), why = (t: string) => (d.note ? `${t}: ${d.note}` : t);
  switch (g.what) {
    case 'created': return tx('{who} prepared the auction', { who });
    case 'changed': return tx('{who} changed the plan', { who });
    case 'asked': return tx('{who} asked for the permission to start', { who });
    case 'refused': return why(tx('{who} sent the plan back', { who }));
    case 'scheduled': return tx('{who} put the auction on the calendar', { who });
    case 'reminded': return tx('{who} reminded {n} firms', { who, n: d.firms ?? 0 });
    case 'started': return tx('The auction started');
    case 'start_now': return tx('{who} started the auction at once', { who });
    case 'extended': return tx('A late bid added {t}', { t: span(Number(d.seconds)) });
    case 'longer': return why(tx('{who} gave {t} more time', { who, t: span(Number(d.seconds)) }));
    case 'level': return d.why === 'target' ? tx('Target reached: firms now see "{level}"', { level: levelName(kind, Number(d.to)) }) : tx('{who} changed what firms see to "{level}"', { who, level: levelName(kind, Number(d.to)) });
    case 'manager': return tx('{who} handed the auction to a colleague', { who });
    case 'paused': return why(tx('{who} paused the auction', { who }));
    case 'resumed': return tx('{who} went on with the auction', { who });
    case 'cancelled': return why(tx('{who} cancelled the auction', { who }));
    case 'out': return d.why === 'no_rate' ? tx('{firm} is out: there is no exchange rate for its currency', { firm }) : d.why === 'round' ? tx('{firm} does not go on to the next round', { firm }) : d.why === 'knockout' ? tx('{firm} is out: its first price was not among the lowest', { firm }) : why(tx('{who} took {firm} out', { who, firm }));
    case 'back': return tx('{who} let {firm} in again', { who, firm });
    case 'joined': return tx('{firm} accepted the rules', { firm });
    case 'declined': return tx('{firm} does not take part', { firm });
    case 'strike_asked': return `${tx('{firm} wants to take back {m}', { firm, m: price() })}: ${d.reason ?? ''}`;
    case 'struck': return tx('{who} struck out {m} of {firm}', { who, firm, m: price() });
    case 'strike_refused': return tx('{who} left {m} of {firm} as it is', { who, firm, m: price() });
    case 'left': return tx('{firm} dropped out', { firm });
    case 'round_over': return why(kind === 'two_envelope' ? tx('The time for closed prices is over') : tx('Round {n} is over', { n: d.round }));
    case 'round': return tx('Round {n} started', { n: d.round });
    case 'bid_for': return why(tx('{who} entered a price for {firm}', { who, firm }));
    case 'filled': return tx('The whole quantity is placed: {item}', { item });
    case 'sale_recorded': return tx('{who} wrote the sale into the register of scrap sales', { who });
    case 'ended': return why(tx('The auction is over'));
    case 'next_stage': return tx('The second stage follows as {no}', { no: d.number });
    case 'give_up_asked': return why(tx('{who} asked to give up the result', { who }));
    case 'give_up_refused': return why(tx('The result stands'));
    case 'given_up': return why(tx('{who} gave up the result', { who }));
    default: return null;   // "won" is told by the end itself
  }
}

/** One line for each rule of a plan, in the words of the buyer. */
export function planTexts(a: AuctionRow, engine: Engine): string[] {
  const step = a.step_kind === 'pct' ? pctText(fmtNum(a.step)) : money(a.step, a.currency), out: string[] = [];
  if (engine === 'english' || engine === 'sealed') out.push(tx('Runs for {t}', { t: span(a.duration_s) }));
  if (engine === 'english') out.push(a.ext_max > 0 ? tx('A bid in the last {a} adds {b}, at most {n} times.', { a: span(a.ext_window_s), b: span(a.ext_s), n: a.ext_max }) : tx('It is not extended'), a.step > 0 ? (a.kind === 'sale' ? tx('Smallest increase {p}', { p: step }) : tx('Smallest step {p}', { p: step })) : tx('No smallest step'));
  if (byClock(engine)) out.push(tx('The price changes every {t}', { t: span(a.interval_s) }));
  if (engine === 'turns') out.push(tx('{n} rounds in turn, {t} for each firm', { n: a.rounds, t: span(a.interval_s) }), a.step > 0 ? tx('Smallest step {p}', { p: step }) : tx('No smallest step'));
  if (a.rounds > 1 && engine !== 'turns') out.push(tx('{n} rounds', { n: a.rounds }));
  if (a.kind === 'rate') out.push(tx('Firms bid with a discount on your list prices'));
  if (a.kind === 'criteria' && a.criteria) out.push(...criteriaTexts(a.criteria));
  if (engine === 'yankee') out.push(tx('The unit price rises; each firm takes a part of the quantity at the price of the moment'));
  if (engine === 'brazil') out.push(tx('The unit price falls; the firms write how much they can supply, as long as they cover the need'));
  if (a.kind === 'package') out.push(tx('Firms may give a lower price for several items together; the cheapest combination wins'));
  if (a.kind === 'sale') out.push(tx('You sell: the highest price wins'));
  if (a.kind === 'knockout') out.push(tx('Only the {n} firms with the lowest first prices take part.', { n: a.keep ?? 3 }));
  if (a.kind === 'vickrey') out.push(tx('The winner is paid the second lowest price'));
  if (a.kind === 'two_stage') out.push(tx('Then the best {n} firms: a price that rises from {p} below the best price, every {t}', { n: a.keep ?? 3, p: pctText(fmtNum(a.depth ?? 10)), t: span(a.interval_s) }));
  if (a.kind === 'open_sealed') out.push(tx('Random end within {t}', { t: span(a.random_s ?? 600) }), tx('Then a last closed price from the firms within {p} of the best one, {n} at least', { p: pctText(fmtNum(a.near ?? 10)), n: a.keep ?? 3 }));
  if (kindOf(a.kind).levels.length > 1) out.push(tx('Firms see: {level}', { level: levelName(a.kind, a.level) }));
  return out;
}

export type Offered = { vendor: string; total: number | null };
/** Which kind fits the prices of the RFQ. `totals` in one currency. */
export function advise(firms: Offered[], tech: boolean): { kind: Kind; why: string } {
  const t = firms.map((f) => f.total).filter((x): x is number => x != null && x > 0).sort((a, b) => a - b), gap = t.length > 1 ? ((t[1] - t[0]) / t[0]) * 100 : 0;
  if (tech) return { kind: 'two_envelope', why: tx('The technical evaluation is not finished, so the prices should stay closed until then.') };
  if (t.length < 3) return { kind: 'sealed', why: t.length === 2 ? tx('Only two firms have quoted. A closed price lets neither of them guess what the other does.') : tx('There are not enough quotes for a race yet. A closed price works with few firms too.') };
  if (gap > 8) return { kind: 'sealed', why: tx('One firm is {p} ahead. If it saw its place it would stop going down; with a closed price it has to give its best.', { p: lower(t[1], t[0]) }) };
  return { kind: 'english_rank', why: tx('At least three firms with prices close to each other: they will push each other down.') };
}

/** Where somebody of the company stepped in while the auction ran, oldest first. The clock and the firms themselves are left out. */
const HAND = new Set(['level', 'manager', 'paused', 'resumed', 'longer', 'out', 'back', 'struck', 'strike_refused', 'bid_for', 'cancelled', 'give_up_asked', 'give_up_refused', 'given_up']);
export const steppedIn = (list: Happened[]): Happened[] => list.filter((x) => x.what && HAND.has(x.what)).reverse();

export type FirmSum = { firm: AuctionFirm; bids: number; first: number | null; last: number | null; place: number | null; won: number };
/** One row for each firm: from its first to its last price over all items it has priced, and what it won. */
export function firmSums(b: AuctionBoard): FirmSum[] {
  const gone = new Set(b.strikes.filter((s) => s.accepted).map((s) => s.bid)), one = b.items.length === 1;
  return [...b.firms].map((firm) => {
    const own = b.bids.filter((x) => x.vendor === firm.vendor && x.score != null && !gone.has(x.id)), ends = byQty(b.engine) ? [] : b.items.flatMap((i) => { const l = own.filter((x) => x.item === i.id); return l.length ? [[l[0].score!, l[l.length - 1].score!]] : []; });
    return { firm, bids: b.bids.filter((x) => x.vendor === firm.vendor && x.by !== 'start').length, first: ends.length ? ends.reduce((t, x) => t + x[0], 0) : null, last: ends.length ? ends.reduce((t, x) => t + x[1], 0) : null, place: one && !byQty(b.engine) ? firm.items?.[b.items[0].id]?.place ?? null : null, won: b.items.filter((i) => winnersOf(i).includes(firm.vendor)).length };
  }).sort((x, y) => y.won - x.won || (x.firm.state === 'out' ? 1 : 0) - (y.firm.state === 'out' ? 1 : 0) || (x.place ?? 999) - (y.place ?? 999) || (b.auction.kind === 'sale' ? (y.last ?? 0) - (x.last ?? 0) : (x.last ?? Infinity) - (y.last ?? Infinity)) || x.firm.name.localeCompare(y.firm.name));
}

/** All prices of an auction as rows of a sheet, oldest first. */
export function sheet(b: AuctionBoard, at: (t: string) => string): (string | number)[][] {
  const name = new Map(b.firms.map((f) => [f.vendor, f.name])), item = new Map(b.items.map((i) => [i.id, i.name])), gone = new Map(b.strikes.map((s) => [s.bid, s.accepted])), cur = b.auction.currency, shared = byQty(b.engine), crit = b.auction.kind === 'criteria', more = (q: string, t: string, n: string | number, p: string): (string | number)[] => [...(shared ? [q || n] : []), ...(crit ? [t || p] : [])];
  return [[tx('Time'), tx('Item'), tx('Firm'), tx('Round'), `${tx('Price')} (${cur})`, tx('Rank'), tx('Entered by'), tx('Note'), ...more(tx('Qty'), tx('Terms'), '', '')],
    ...moves(b).map((x) => [x.by === 'start' ? 'RFQ' : at(x.at), item.get(x.item) ?? '', name.get(x.vendor) ?? '', x.stage, x.score ?? '', x.place ?? '', x.by === 'start' ? 'RFQ' : x.by === 'auto' ? tx('The system') : x.by === 'buyer' ? tx('The buyer') : tx('The firm'), [gone.get(x.id) ? tx('Struck out') : '', x.note].filter(Boolean).join(': '), ...more('', '', x.qty ?? '', termsText(x.terms))]),
    ...(b.packages ?? []).filter((p) => p.items).map((p) => [p.won ? tx('Winner') : '', p.items!.map((i) => item.get(i)).join(' + '), name.get(p.vendor) ?? '', '', p.score ?? '', '', tx('The firm'), tx('Package')])];
}
