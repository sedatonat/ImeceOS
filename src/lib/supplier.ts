// The pages of a firm (/supplier): what sp_home(), sp_rfq() and sp_auction() answer, and where an RFQ stands for the firm.
import { fmtDay, fmtMoney, pctText } from './format';
import { L, tx, uiLocale } from './tx';

export type OwnRound = { round: number; reason: string; opened_at: string; due: string | null; sent_at: string | null; sealed: boolean; total: number | null; currency: string | null; carried: boolean };
export type Brief = {
  id: string; number: string; kind: string; engine: Engine; phase: Phase; starts_at: string; ends_at: string | null; accepted: boolean; state: 'in' | 'out'; items: number;
  currency?: string; last?: number; left?: number; place?: number; firms?: number; leads?: number; won?: number; decided?: boolean; given_up?: boolean;
};
export type Engine = 'english' | 'sealed' | 'dutch' | 'japanese' | 'turns' | 'yankee' | 'brazil';
export type Phase = 'soon' | 'live' | 'paused' | 'closing' | 'between' | 'ended' | 'cancelled';
export type Result = { state: 'won' | 'lost' | 'cancelled'; place?: number; of?: number; reason?: string; at?: string; items?: number; orders?: string[] };
export type HomeRfq = {
  id: string; number: string; title: string; project: string | null; company: string; vendor: string; status: string; closes_at: string | null; by_hour: boolean; sent_at: string; new: boolean;
  answer: 'yes' | 'no' | null; terms_at: string | null; hold: string | null; round: number; rounds: OwnRound[]; priced: number | null; lines: number; unread: number;
  talk: { body: string; at: string; mine: boolean } | null; auction: Brief | null; result: Result | null; /** the buyer took the firm off the list */ out?: boolean;
};
export type OpenRfq = { id: string; number: string; title: string; project: string | null; company: string; closes_at: string | null; by_hour: boolean; lines: number };
export type Home = {
  looking: boolean; now: string; me: { name: string | null; email: string; phone: string | null; lang: 'tr' | 'en'; mail_on: boolean } | null;
  firms: { org: string; company: string; id: string; name: string; role: 'owner' | 'member' }[]; rfqs: HomeRfq[]; open: OpenRfq[];
};
export type QuoteBody = { currency?: string; lead_days?: number; payment_terms?: string; delivery_terms?: string; validity_date?: string; lines: { id: string; price?: number; free?: boolean; lead_days?: number; compliant?: boolean; note?: string }[] };
export type Line = { id: string; no: number; item: string; qty: number; unit: string; code?: string; brand?: string; model?: string; maker?: string; size?: string; drawing?: string; needed?: string; last?: number };
export type Paper = { id: string; name: string; size: number | null; at: string; mine: boolean; category: string | null };
export type Said = { id: string; kind: 'chat' | 'notice'; mine: boolean; who: string | null; body: string; at: string; /** for the company only: with which firm */ vendor?: string | null };
export type OneRfq = {
  id: string; number: string; title: string; status: string; company: string; project: string | null; buyer: string | null; looking: boolean; now: string; firm: { id: string; name: string };
  closes_at: string | null; by_hour: boolean; questions_until: string | null; sealed: boolean; two_step: boolean; round: number; open_to_all: boolean; hold: string | null; auction: Brief | null; out?: boolean;
  terms: { currency?: string; payment?: string; incoterm?: string; address?: string; latest_delivery?: string; partial?: boolean; pricing?: string; valid_until?: string; bonds?: string; instructions?: string; criteria?: string };
  invited: boolean; sent_at: string | null; answer: 'yes' | 'no' | null; answered_at: string | null; terms_at: string | null; source: string | null; lines: Line[]; rounds: OwnRound[]; folder: string | null; draft: QuoteBody | null; sent: QuoteBody | null;
  addenda: { id: string; no: number; title: string | null; body: string | null; at: string; new_due: string | null; seen: boolean }[]; files: Paper[];
  /** Only after the invitation: an open RFQ can be read before joining it. */
  talk?: Said[]; read_at?: string | null; questions?: { id: string; body: string; at: string; mine: boolean; answer: string | null; answered_at: string | null }[]; unread?: number; result?: Result | null;
};

export const STAGES = L(['New invitation', 'In preparation', 'Quote sent', 'In the auction', 'Result announced']);
export type Tone = 'ok' | 'warn' | 'danger' | 'muted' | 'gold';
type Standing = Pick<HomeRfq, 'status' | 'answer' | 'result' | 'rounds' | 'round' | 'auction' | 'closes_at' | 'priced' | 'out'>;

const SYMBOL: Record<string, string> = { EUR: '€', USD: '$', GBP: '£', TRY: '₺' };
export const money = (v: number | null | undefined, cur?: string | null, d = 2) => (v == null ? '—' : `${fmtMoney(v, d)} ${SYMBOL[cur ?? ''] ?? cur ?? ''}`.trim());
/** A price of one unit: four decimals only where it has them. */
export const unitMoney = (v: number | null | undefined, cur?: string | null) => money(v, cur, v != null && Math.abs(v * 100 - Math.round(v * 100)) > 1e-6 ? 4 : 2);
/** "4,2%" or "%4,2": how much lower `to` is than `from`. */
export const lower = (from: number, to: number) => pctText(((1 - to / from) * 100).toLocaleString(uiLocale(), { maximumFractionDigits: 1 }));

const over = (r: Pick<HomeRfq, 'closes_at'>, now: number) => !!r.closes_at && Date.parse(r.closes_at) <= now;
const quoted = (r: Pick<HomeRfq, 'rounds'>) => r.rounds.filter((x) => x.total !== null && x.reason !== 'auction');
/** The price of the running round was given by the firm itself, or typed by the buyer for it. A price carried over from the round before is none. */
export const answered = (r: Pick<HomeRfq, 'rounds' | 'round'>) => r.rounds.some((x) => x.round === r.round && !x.carried && (x.sent_at !== null || x.total !== null));

/** 0 new invitation · 1 in preparation · 2 quote sent · 3 in the auction · 4 finished */
export function stageOf(r: Standing, now: number): 0 | 1 | 2 | 3 | 4 {
  if (r.result) return 4;
  const a = r.auction;
  if (a && !a.given_up) {
    if (a.state === 'in' && ['soon', 'live', 'paused', 'closing', 'between'].includes(a.phase)) return 3;
    if (a.phase === 'ended' && a.decided) return 4;
  }
  if (r.out) return 4;
  const ever = quoted(r).length > 0;
  // The round an auction has written asks nobody for a new price.
  if (answered(r) || (ever && r.rounds.some((x) => x.round === r.round && x.reason === 'auction'))) return 2;
  if (r.status !== 'open' || over(r, now)) return ever ? 2 : 4;
  if (r.answer === 'no') return 4;
  return ever || r.answer === 'yes' || r.priced ? 1 : 0;
}

/** The day an RFQ waits for: its closing, or the auction once there is one. A running auction comes before everything else. */
export const nextDay = (r: HomeRfq, now: number): string | null => { const a = r.auction; return stageOf(r, now) === 3 && a ? (a.phase === 'soon' ? a.starts_at : a.ends_at ?? a.starts_at) : r.closes_at; };
/** The same day in words: a closing without an hour comes as the midnight after its last day. */
export const nextDayText = (r: HomeRfq, now: number) => { const d = nextDay(r, now); return fmtDay(d && d === r.closes_at && !r.by_hour ? new Date(Date.parse(d) - 432e5) : d); };
const doneDay = (r: HomeRfq) => Date.parse(r.result?.at ?? r.auction?.ends_at ?? r.closes_at ?? r.sent_at);
/** Going on: the nearest day first. Finished: the newest first, after all others. */
export function inOrder<T extends HomeRfq>(rows: T[], now: number): T[] {
  const w = new Map(rows.map((r) => { const over = stageOf(r, now) === 4, d = nextDay(r, now); return [r, [over ? 1 : 0, over ? -doneDay(r) : d ? Date.parse(d) : Infinity] as const]; }));
  return [...rows].sort((a, b) => { const [x, y] = [w.get(a)!, w.get(b)!]; return x[0] - y[0] || (x[1] === y[1] ? 0 : x[1] - y[1]) || a.number.localeCompare(b.number); });
}

/** First and last price of the firm, as far as it has given any. */
export function ownPrices(r: Pick<HomeRfq, 'rounds' | 'auction'>): { first: number | null; last: number | null; currency: string | null } {
  const t = r.rounds.filter((x) => x.total !== null), a = r.auction;
  const live = a?.last != null && ['live', 'paused', 'closing', 'between', 'ended'].includes(a.phase) ? a.last : null;
  return { first: t[0]?.total ?? null, last: live ?? t[t.length - 1]?.total ?? null, currency: t[t.length - 1]?.currency ?? a?.currency ?? null };
}

export function leftText(ms: number): string {
  const h = ms / 36e5;
  return h >= 48 ? tx('{n} days left', { n: Math.floor(h / 24) }) : h >= 1 ? tx('{n} hours left', { n: Math.floor(h) }) : ms > 0 ? tx('{n} minutes left', { n: Math.max(1, Math.floor(ms / 6e4)) }) : tx('Time is up');
}
/** 08:42, or 1:08:42. Rounded up, so that 00:00 means over. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds - 1e-6)), p = (v: number) => String(v).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${p(Math.floor(s / 60))}:${p(s % 60)}`;
}

/** The short word on a card. */
export function cardNote(r: Standing & Pick<HomeRfq, 'hold'>, now: number): { text: string; tone: Tone } {
  const stage = stageOf(r, now), a = r.auction, closes = r.closes_at ? Date.parse(r.closes_at) - now : null;
  const time = (): { text: string; tone: Tone } => (closes === null ? { text: tx('No closing date'), tone: 'muted' } : { text: leftText(closes), tone: closes < 864e5 ? 'warn' : 'muted' });
  if (stage === 4) {
    const won = r.result ? r.result.state === 'won' : !a?.given_up && (a?.won ?? 0) > 0, place = r.result ? r.result.place : a?.place;
    if (r.result?.state === 'cancelled') return { text: tx('Cancelled'), tone: 'muted' };
    if (won) return { text: tx('You won'), tone: 'ok' };
    if (r.result || (a?.phase === 'ended' && a.decided && !a.given_up)) return { text: place && place > 1 ? tx('Place {n}', { n: place }) : tx('Not won'), tone: 'muted' };
    return { text: r.out ? tx('Closed by the buyer') : r.answer === 'no' ? tx('You declined') : tx('Time is up'), tone: 'muted' };
  }
  if (stage === 3) {
    if (a!.phase === 'soon') return a!.accepted ? { text: tx('The auction is coming'), tone: 'gold' } : { text: tx('Accept the auction rules'), tone: 'warn' };
    return a!.phase === 'live' ? { text: tx('Auction running'), tone: 'gold' } : a!.phase === 'paused' ? { text: tx('Auction paused'), tone: 'warn' } : { text: tx('Result is being prepared'), tone: 'muted' };
  }
  if (stage === 2) {
    const mine = r.rounds.find((x) => x.round === r.round);
    return mine?.sealed && !over(r, now) ? { text: tx('In a closed envelope'), tone: 'muted' } : { text: tx('Being evaluated'), tone: 'muted' };
  }
  if (stage === 1 && quoted(r).length) return { text: tx('New price round'), tone: 'warn' };
  return time();
}

/** What is new for the bell: invitations nobody answered, unread messages, new price rounds, auctions to accept or under way. Most urgent first. */
export function news(h: Pick<Home, 'rfqs'>, now: number): { id: string; title: string; text: string; tab?: 'talk' | 'auction' }[] {
  const out: { id: string; title: string; text: string; tab?: 'talk' | 'auction'; w: number }[] = [];
  for (const r of h.rfqs) {
    const s = stageOf(r, now), a = r.auction;
    if (s === 3 && a!.phase === 'live') out.push({ id: r.id, title: r.title, text: tx('The auction is running'), tab: 'auction', w: 0 });
    else if (s === 3 && a!.phase === 'soon' && !a!.accepted) out.push({ id: r.id, title: r.title, text: tx('Accept the auction rules'), tab: 'auction', w: 1 });
    if (r.unread) out.push({ id: r.id, title: r.title, text: tx('{n} new messages', { n: r.unread }), tab: 'talk', w: 2 });
    if (s === 1 && quoted(r).length) out.push({ id: r.id, title: r.title, text: tx('The buyer asks for a new price'), w: 3 });
    if (s === 0) out.push({ id: r.id, title: r.title, text: tx('You are invited, no answer yet'), w: 4 });
  }
  return out.sort((x, y) => x.w - y.w).map(({ w: _, ...x }) => x);
}

export const ROUND_NAME: Record<string, string> = L({
  initial: 'First quote', price_reduction: 'Price reduction', mr_revision: 'Changed items', clarification: 'After clarification', bafo: 'Final offer', other: 'New round', auction: 'Auction',
});
export const LOST_WHY: Record<string, string> = L({
  higher_price: 'Another price was lower.', lowest_compliant: 'Another price was lower.', best_value: 'Another offer was rated higher in total.', delivery: 'Another delivery time was shorter.',
  technical: 'The technical evaluation was not passed.', tech_rejected: 'The technical evaluation was not passed.', late_or_incomplete: 'The quote was late or incomplete.', other: 'Another offer was chosen.',
});
export const NO_WHY: [string, string][] = L([
  ['no_product', 'We do not sell this'], ['short_time', 'The time is too short'], ['no_capacity', 'We have no capacity now'], ['not_interested', 'We are not interested'], ['other', 'Another reason'],
]);

/** The links of a page of the firm; a member of the company who looks with the eyes of a firm keeps `as`. */
export const portal = (path = '', as?: string | null, q: Record<string, string | undefined> = {}) => {
  const p = new URLSearchParams(Object.entries({ ...q, as: as ?? undefined }).filter((x): x is [string, string] => !!x[1])).toString();
  return `/supplier${path}${p ? `?${p}` : ''}`;
};
