// What the other Supply Chain screens say about invitations and auctions (read functions of 0190). Plain functions, no database.
import { kindOf, type Kind } from './auction';
import { istDay } from './day';
import { fmtDay, fmtTime } from './format';
import type { Zone } from './procurement';
import { L, tx } from './tx';

/** One auction (rfq_auction_facts). Money is null without the price right and while the auction runs. */
export type AuctionFact = {
  id: string; rfq_id: string; rfq: string; title: string; rfq_status: string; project_id: string | null; category: string | null; number: string; kind: Kind;
  phase: 'draft' | 'waiting' | 'soon' | 'live' | 'paused' | 'closing' | 'between' | 'ended' | 'cancelled'; starts_at: string | null; ended_at: string | null; given_up: boolean; decided: boolean; manager: string | null; manager_name: string | null;
  firms: number; accepted: number; bidding: number; winners: string[] | null; currency: string; /** worth of one unit of the currency */ usd: number | null; value: number | null;
  /** best price before and after, of the items that have both */ first_price: number | null; last_price: number | null; /** of the firm that was asked for */ place: number | null; won: number | null;
};
/** How a firm answers (rfq_invite_facts). `hours`: the middle value until its first answer. */
export type InviteFact = { vendor_id: string; asked: number; answered: number; quoted: number; hours: number | null; auctions: number; joined: number; won: number };
/** An open RFQ and what is still to do (rfq_work). */
export type RfqWork = { rfq_id: string; number: string; title: string; status: string; project_id: string | null; buyer: string | null; closes_at: string | null; asked: number; inside: number; quoted: number; silent: number; unread: number };
/** The unit price an auction ended with, in USD (rfq_auction_prices). `key` as in procurement_prices. */
export type MarketPrice = { key: string; rfq_id: string; number: string; on_day: string; price: number | null; before: number | null; firms: number };
export type AuctionShare = { n: number; auctions: number; usd: number | null; auction_usd: number | null; large: { id: string; number: string; title: string; usd: number }[] };

type Tone = 'gold' | 'warn' | 'ok' | 'muted';
export const auctionHref = (a: Pick<AuctionFact, 'rfq_id'>, tab = 'ihale') => `/app/rfq/${a.rfq_id}?sekme=${tab}`;
/** The result is there and nobody has written the award yet. */
export const awaitsAward = (a: Pick<AuctionFact, 'phase' | 'decided' | 'given_up' | 'rfq_status'>) => a.phase === 'ended' && a.decided && !a.given_up && a.rfq_status === 'open';
const NOW = ['live', 'paused', 'closing', 'between'];
/** On the calendar, running, or decided and waiting for its award. */
export const inAuction = (a: AuctionFact) => a.phase === 'soon' || NOW.includes(a.phase) || awaitsAward(a);

/** Where an auction stands, in a few words. */
export function auctionState(a: Pick<AuctionFact, 'phase' | 'starts_at' | 'decided' | 'given_up' | 'rfq_status'>, today: string): { text: string; tone: Tone } {
  const at = a.starts_at ? fmtTime(a.starts_at) : '';
  switch (a.phase) {
    case 'draft': return { text: tx('Draft'), tone: 'muted' };
    case 'waiting': return { text: tx('Waits for a permission'), tone: 'warn' };
    case 'soon': return { text: istDay(a.starts_at) === today ? tx('Today at {t}', { t: at }) : `${fmtDay(a.starts_at)} ${at}`, tone: 'gold' };
    case 'live': return { text: tx('Auction running'), tone: 'gold' };
    case 'paused': return { text: tx('Auction paused'), tone: 'warn' };
    case 'closing': return { text: tx('Result is being prepared'), tone: 'muted' };
    case 'between': return { text: tx('Between two rounds'), tone: 'warn' };
    case 'cancelled': return { text: tx('Cancelled'), tone: 'muted' };
    default: return a.given_up ? { text: tx('Result given up'), tone: 'muted' } : !a.decided ? { text: tx('Nobody won'), tone: 'muted' } : awaitsAward(a) ? { text: tx('The award is missing'), tone: 'warn' } : { text: tx('Decided'), tone: 'ok' };
  }
}
/** What needs eyes first: running, then the next ones to start, then results without an award, then plans that wait. Finished ones are left out. */
export function agenda(list: AuctionFact[]): AuctionFact[] {
  const rank = (a: AuctionFact) => (NOW.includes(a.phase) ? 0 : a.phase === 'soon' ? 1 : awaitsAward(a) ? 2 : a.phase === 'waiting' ? 3 : 9), day = (a: AuctionFact) => a.starts_at ?? '9';
  return list.filter((a) => rank(a) < 9).sort((a, b) => rank(a) - rank(b) || day(a).localeCompare(day(b)) || a.number.localeCompare(b.number));
}

export type Gain = { n: number; /** best first prices and results in USD */ before: number; after: number; /** null without a price to compare */ pct: number | null; firms: number };
/** What the finished auctions brought: from the best price before to the result. */
export function gainOf(list: AuctionFact[]): Gain {
  const done = list.filter((a) => a.phase === 'ended' && a.decided && !a.given_up), both = done.filter((a) => a.first_price != null && a.last_price != null && a.usd != null), sum = (f: (a: AuctionFact) => number) => both.reduce((t, a) => t + f(a) * a.usd!, 0);
  const before = sum((a) => a.first_price!), after = sum((a) => a.last_price!);
  return { n: done.length, before, after, pct: before > 0 ? (1 - after / before) * 100 : null, firms: done.length ? done.reduce((t, a) => t + a.bidding, 0) / done.length : 0 };
}
/** Per type of auction, the one that brought the most first. */
export const gainByKind = (list: AuctionFact[]): (Gain & { kind: Kind; name: string })[] => [...new Set(list.map((a) => a.kind))].map((k) => ({ kind: k, name: kindOf(k).name, ...gainOf(list.filter((a) => a.kind === k)) })).filter((g) => g.n > 0).sort((a, b) => (b.pct ?? -99) - (a.pct ?? -99) || b.n - a.n);

/** Which auction fits a group of the category matrix; nothing where there is hardly anybody to compete. */
export const FITS: Record<Zone, { kind: Kind | null; why: string }> = L({
  leverage: { kind: 'english_rank', why: 'Many firms and much money: an open auction moves the price here.' },
  routine: { kind: 'sealed', why: 'Small amounts: one closed price is quick and enough.' },
  strategic: { kind: 'two_envelope', why: 'Quality decides: look at the technical part first, then open the prices.' },
  bottleneck: { kind: null, why: 'Few firms: an auction brings little here. Secure the supply first.' },
});

/** Share of the invitations a firm answered with a price, 0 to 100. */
export const quoteRate = (f?: Pick<InviteFact, 'asked' | 'quoted'>) => (f && f.asked > 0 ? (f.quoted / f.asked) * 100 : null);
/** "3 hours", "2 days": how long a firm needs for its first answer. */
export const answerTime = (h: number | null | undefined) => (h == null ? '—' : h < 1 ? tx('under an hour') : Math.round(h) < 48 ? tx('{n} hours', { n: Math.round(h) }) : tx('{n} days', { n: Math.round(h / 24) }));
/** The materials of the price page with the auctions that set a price for them, newest first. */
export function pricesOf(list: MarketPrice[], key: string): (MarketPrice & { price: number })[] { return list.filter((p): p is MarketPrice & { price: number } => p.key === key && p.price != null).sort((a, b) => b.on_day.localeCompare(a.on_day) || b.number.localeCompare(a.number)); }

export type DeskJob = { id: string; href: string; kind: 'auction' | 'silent' | 'unread'; text: string; title: string; project: string | null; urgent: boolean };
/** What waits for a buyer in the RFQs: the own auctions, messages of firms that nobody has read, firms that have not answered. */
export function deskJobs(buyer: string, auctions: AuctionFact[], work: RfqWork[], today: string, now: number): DeskJob[] {
  const mine = agenda(auctions.filter((a) => a.manager === buyer)).map((a): DeskJob => {
    const s = auctionState(a, today); return { id: a.id, href: auctionHref(a, awaitsAward(a) ? 'odul' : 'ihale'), kind: 'auction', text: s.text, title: a.title, project: a.project_id, urgent: s.tone !== 'muted' && (a.phase !== 'soon' || istDay(a.starts_at) === today) };
  }), own = work.filter((w) => w.buyer === buyer);
  const talk = own.filter((w) => w.unread > 0).map((w): DeskJob => ({ id: `m${w.rfq_id}`, href: `/app/rfq/${w.rfq_id}?sekme=iletisim`, kind: 'unread', text: tx('{n} unread messages of firms', { n: w.unread }), title: w.title, project: w.project_id, urgent: true }));
  const quiet = own.filter((w) => w.silent > 0 && w.closes_at && Date.parse(w.closes_at) > now).map((w): DeskJob => ({ id: `s${w.rfq_id}`, href: `/app/rfq/${w.rfq_id}?sekme=teklifci`, kind: 'silent', text: tx('{n} firms have not answered yet', { n: w.silent }), title: w.title, project: w.project_id, urgent: Date.parse(w.closes_at!) - now < 2 * 864e5 }));
  return [...mine, ...talk, ...quiet];
}
