// Procurement pages: flow board, buyer desks, quote comparison, vendor league, category strategy, price tracking (server + client, no I/O here).
import { byUrgency, STATION, urgency, type Station, type SupplyLine } from './supply-chain';
import { tx } from './tx';

/** Sum that stays null when nothing is known, so a hidden price never shows as 0. */
export const known = <T,>(xs: T[], f: (x: T) => number | null | undefined): number | null => {
  const v = xs.map(f).filter((x): x is number => x !== null && x !== undefined);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
};
export const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return !s.length ? 0 : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// ── Flow board and buyer desks ────────────────────────────────────────────────
export const BOARD: Station[] = ['mr_approval', 'mr_approved', 'rfq', 'po_approval', 'ordered'];
/** The columns of the flow board. What stands in an auction leaves "Out for quotes" and comes back after the award. */
export type Stage = Station | 'auction';
export const FLOW: Stage[] = ['mr_approval', 'mr_approved', 'rfq', 'auction', 'po_approval', 'ordered'];
export const stageName = (s: Stage) => (s === 'auction' ? tx('In auction') : STATION[s]);
/** One card: the lines of a requisition that stand at the same stage. `first` is its most urgent line. */
export type Request = { id: string; station: Stage; lines: SupplyLine[]; first: SupplyLine; usd: number | null; buyers: string[] };

/** `auctioned`: numbers of the RFQs that are in an auction now. */
export function requests(lines: SupplyLine[], auctioned?: { has: (rfq: string) => boolean }): Request[] {
  const g = new Map<string, SupplyLine[]>(), at = (l: SupplyLine): Stage => (l.station === 'rfq' && l.rfq && auctioned?.has(l.rfq) ? 'auction' : l.station);
  for (const l of lines) if (BOARD.includes(l.station)) { const s = at(l), k = s === 'auction' ? `${s}|${l.mr_id}|${l.rfq}` : `${s}|${l.mr_id}`; const a = g.get(k); if (a) a.push(l); else g.set(k, [l]); }
  return [...g].map(([id, ls]) => {
    const s = [...ls].sort(byUrgency);
    return { id, station: at(s[0]), lines: s, first: s[0], usd: known(s, (l) => l.usd), buyers: [...new Set(s.map((l) => l.buyer).filter((b): b is string => !!b))] };
  }).sort((a, b) => urgency(a.first) - urgency(b.first));
}

export type Buyer = { id: string; name: string };
/** Everyone who holds at least one line today, by name. */
export function buyersOf(lines: SupplyLine[]): Buyer[] {
  const m = new Map<string, string>();
  for (const l of lines) if (l.buyer_id && l.buyer) m.set(l.buyer_id, l.buyer);
  return [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Lines at the quoting stage that would even out the "will not make it" load of the busiest and the least busy buyer. */
export function balance(lines: SupplyLine[], buyers: Buyer[]): { from: Buyer; to: Buyer; a: number; b: number; move: SupplyLine[] } | null {
  if (buyers.length < 2) return null;
  const load = buyers.map((b) => ({ b, risk: lines.filter((l) => l.buyer_id === b.id && l.risk) })).sort((x, y) => y.risk.length - x.risk.length);
  const hi = load[0], lo = load[load.length - 1], half = Math.floor((hi.risk.length - lo.risk.length) / 2);
  if (half < 1) return null;
  const move = hi.risk.filter((l) => l.station === 'rfq' || l.station === 'mr_approved').sort(byUrgency).slice(0, half);
  return move.length ? { from: hi.b, to: lo.b, a: hi.risk.length, b: lo.risk.length, move } : null;
}

// ── Quote comparison ──────────────────────────────────────────────────────────
export type BidLine = { id: string; description: string; qty: number; unit: string; est: number | null; need: string | null };
export type BidVendor = { id: string; name: string; tech: string; terms: string | null; otif: number | null; conflict?: boolean };
/** Unit price in USD. */
export type Quote = { line: string; vendor: string; price: number | null; lead: number | null; compliant: boolean; round: number };
export type Weights = { price: number; lead: number; record: number };
export type Bid = BidVendor & { total: number; lead: number | null; full: boolean; usable: boolean; score: number };

/** The first price a firm gave for an item, when a later round changed it. */
export function firstOf(quotes: Quote[], line: string, vendor: string): number | null {
  const own = quotes.filter((q) => q.line === line && q.vendor === vendor && q.price !== null).sort((a, b) => a.round - b.round), a = own[0]?.price ?? null, b = own.at(-1)?.price ?? null;
  return a !== null && b !== null && Math.abs(a - b) > 1e-9 ? a : null;
}
/** The last round counts. */
export const quoteOf = (quotes: Quote[], line: string, vendor: string) => quotes.filter((q) => q.line === line && q.vendor === vendor).sort((a, b) => b.round - a.round)[0] as Quote | undefined;

/** Score 0–100: cheapest total, shortest delivery and delivery record against each other. A bidder without a record gets the average of the others. */
export function scoreBids(lines: BidLine[], vendors: BidVendor[], quotes: Quote[], w: Weights): Bid[] {
  const sum = w.price + w.lead + w.record || 1;
  const rec = vendors.map((v) => v.otif).filter((x): x is number => x !== null), avg = rec.length ? rec.reduce((a, b) => a + b, 0) / rec.length : 50;
  const rows = vendors.map((v) => {
    const qs = lines.map((l) => ({ l, q: quoteOf(quotes, l.id, v.id) })), full = lines.length > 0 && qs.every(({ q }) => !!q?.price);
    const leads = qs.map(({ q }) => q?.lead).filter((x): x is number => x !== null && x !== undefined);
    return { ...v, full, total: qs.reduce((a, { l, q }) => a + (q?.price ?? 0) * l.qty, 0), lead: leads.length ? Math.max(...leads) : null, usable: full && v.tech !== 'rejected' && qs.every(({ q }) => q!.compliant) };
  });
  const low = Math.min(...rows.filter((r) => r.full).map((r) => r.total)), quick = Math.min(...rows.filter((r) => r.lead !== null).map((r) => Math.max(1, r.lead!)));
  return rows.map((r) => ({ ...r, score: ((r.full && r.total > 0 ? (low / r.total) * 100 : 0) * w.price + (r.lead !== null ? (quick / Math.max(1, r.lead)) * 100 : 0) * w.lead + (r.otif ?? avg) * w.record) / sum }));
}
export const bestBid = (bids: Bid[]) => bids.filter((b) => b.usable).sort((a, b) => b.score - a.score || a.total - b.total)[0] as Bid | undefined;

// ── Vendor league and category strategy ───────────────────────────────────────
export type VendorRow = { id: string; name: string; country: string | null; city: string | null; category: string | null; n: number; otif: number; lead: number | null; spread: number; ppm: number | null; usd: number | null; open: number; /** false: no verdict on this vendor */ scored?: boolean };
/** Delivers less than half in full and on time, and may be judged. */
export const isWeak = (v: VendorRow) => v.scored !== false && v.otif < 50;
export type Category = { code: string; name: string };

/** Large vendors that deliver less than half of their lines in full and on time. */
export function toMeet(vendors: VendorRow[]): VendorRow[] {
  const mid = median(vendors.map((v) => v.usd ?? 0));
  return vendors.filter((v) => isWeak(v) && (v.usd ?? 0) >= mid).sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0));
}

export type Zone = 'strategic' | 'bottleneck' | 'leverage' | 'routine';
export type CategoryRow = Category & { vendors: VendorRow[]; usd: number; otif: number; lead: number; spread: number; difficulty: number; zone: Zone; x: number; y: number };

/** Kraljic matrix. Difficulty 0–100 comes from delivery record (55%), lead time (30%) and its spread (15%); both axes are ranks split at the median. */
export function kraljic(vendors: VendorRow[], categories: Category[]): CategoryRow[] {
  const rows = categories.flatMap((c) => {
    const vs = vendors.filter((v) => v.category === c.code), n = vs.reduce((a, v) => a + v.n, 0);
    if (!n) return [];
    const mean = (f: (v: VendorRow) => number) => vs.reduce((a, v) => a + f(v) * v.n, 0) / n;
    const otif = mean((v) => v.otif), lead = mean((v) => v.lead ?? 0), spread = mean((v) => v.spread);
    return [{ ...c, vendors: [...vs].sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0)), usd: vs.reduce((a, v) => a + (v.usd ?? 0), 0), otif, lead, spread, difficulty: (100 - otif) * 0.55 + (Math.min(lead, 90) / 90) * 30 + (Math.min(spread, 30) / 30) * 15 }];
  });
  const place = (f: (r: (typeof rows)[number]) => number) => { const s = [...rows].sort((a, b) => f(a) - f(b)); return (r: (typeof rows)[number]) => (s.indexOf(r) + 0.5) / s.length; };
  const px = place((r) => r.usd), py = place((r) => r.difficulty);
  return rows.map((r) => { const x = px(r), y = py(r); return { ...r, x, y, zone: (y >= 0.5 ? (x >= 0.5 ? 'strategic' : 'bottleneck') : x >= 0.5 ? 'leverage' : 'routine') as Zone }; });
}

// ── Price tracking ────────────────────────────────────────────────────────────
export type Material = { key: string; description: string; unit: string; usd: number; months: Record<string, number> };
export type PriceRow = Material & { id: string; points: { month: string; price: number }[]; last: number; avg: number; min: number; max: number; change: number; effect: number };

/** Last price against the average of the months before it. `effect`: what that difference means for a year of purchases. */
export function priceRows(materials: Material[]): PriceRow[] {
  return materials.flatMap((m) => {
    const points = Object.entries(m.months).map(([month, price]) => ({ month, price: +price })).sort((a, b) => a.month.localeCompare(b.month));
    if (points.length < 2) return [];
    const v = points.map((p) => p.price), before = v.slice(0, -1), last = v[v.length - 1], avg = before.reduce((a, b) => a + b, 0) / before.length, change = (last / avg - 1) * 100;
    return [{ ...m, id: m.key, points, last, avg, min: Math.min(...v), max: Math.max(...v), change, effect: (m.usd * change) / 100 }];
  }).sort((a, b) => b.effect - a.effect);
}
/** The twelve months that end with the given one, oldest first. */
export const lastMonths = (today: string, n = 12) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - n + i, 1)).toISOString().slice(0, 7));
