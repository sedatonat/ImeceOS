// WMS pages: stock per warehouse and shelf, health zones, count programme, daily pulse, search (server + client, no I/O here).
import { COUNT_EVERY, countDue } from './minstock';
import { addDays, daysBetween, total } from './supply-chain';
import { L } from './tx';

export type Abc = 'A' | 'B' | 'C';
export type RawItem = { key: string; description: string; unit: string | null; abc: string; price: number | null; months: Record<string, number> };
export type RawPlace = { wh: string; key: string; qty: number; held: number; usd: number | null; q90: number; issued: string | null; counted: string | null; lead: number | null; shelves: [string | null, number][] | null };
export type RawStock = { items: RawItem[]; places: RawPlace[] };
export type Material = Omit<RawItem, 'abc' | 'unit'> & { abc: Abc; unit: string };
export type Zone = 'short' | 'healthy' | 'excess' | 'idle';
/** One material in one warehouse. */
export type Stock = {
  id: string; wh: string; item: Material; qty: number; held: number; usd: number | null; daily: number;
  /** days the free quantity lasts at the use of the last 90 days; null = nothing was issued */
  cover: number | null;
  lead: number; issued: string | null; counted: string | null; shelves: { code: string | null; qty: number }[]; zone: Zone;
};
export type Warehouse = { id: string; code: string; name: string; shelves: string[] };

export const LEAD = 21, ENOUGH = 90;
export const ZONES: Zone[] = ['short', 'healthy', 'excess', 'idle'];
export const ZONE: Record<Zone, string> = L({ short: 'Running out', healthy: 'Healthy', excess: 'Excess', idle: 'Not moving' });
export const ZONE_TEXT: Record<Zone, string> = L({
  short: 'Will be gone before a new purchase arrives', healthy: 'Covers the purchase time and does not exceed 90 days',
  excess: 'Lasts longer than 90 days and ties up money', idle: 'Nothing was issued in the last 90 days',
});

export const zoneOf = (cover: number | null, lead: number): Zone => (cover === null ? 'idle' : cover < lead ? 'short' : cover <= ENOUGH ? 'healthy' : 'excess');

export function stockRows(raw: RawStock): { items: Material[]; stock: Stock[] } {
  const items = raw.items.map((i): Material => ({ ...i, unit: i.unit ?? '', abc: i.abc === 'A' || i.abc === 'B' ? i.abc : 'C' })), by = new Map(items.map((i) => [i.key, i]));
  const stock = raw.places.flatMap((p): Stock[] => {
    const item = by.get(p.key);
    if (!item) return [];
    const daily = p.q90 / 90, lead = p.lead ?? LEAD, cover = daily > 0 ? Math.max(0, p.qty - p.held) / daily : null;
    return [{ id: `${p.wh}|${p.key}`, wh: p.wh, item, qty: p.qty, held: p.held, usd: p.usd, daily, cover, lead, issued: p.issued, counted: p.counted, shelves: (p.shelves ?? []).map(([code, qty]) => ({ code, qty })), zone: zoneOf(cover, lead) }];
  });
  return { items, stock };
}

// ── Search ────────────────────────────────────────────────────────────────────
/** Lower case without Turkish or other accents, so "celik" finds "Çelik". */
export const fold = (s: string) => s.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Every word of the search must occur, in any order. */
export function matches(text: string, q: string): boolean {
  const t = fold(text);
  return fold(q).split(/\s+/).every((w) => t.includes(w));
}

// ── Warehouse plan ────────────────────────────────────────────────────────────
export type PlanMode = 'value' | 'idle' | 'short';
export type Bay = { code: string | null; rows: { s: Stock; qty: number; usd: number | null }[]; usd: number; metric: number };
/** The shelves of one warehouse with what lies on them; the metric colours the shelf. Value is split by quantity. */
export function bays(stock: Stock[], codes: string[], mode: PlanMode): Bay[] {
  const loose = stock.some((s) => s.shelves.some((x) => x.code === null));
  return [...codes, ...(loose ? [null] : [])].map((code) => {
    const rows = stock.flatMap((s) => s.shelves.filter((x) => x.code === code).map((x) => ({ s, qty: x.qty, usd: s.usd === null ? null : (s.usd * x.qty) / s.qty }))).sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0));
    const usd = total(rows, (r) => r.usd), idle = rows.filter((r) => r.s.zone === 'idle');
    // Without the price permission idle stock is counted in materials instead of money.
    const metric = mode === 'value' ? usd : mode === 'short' ? rows.filter((r) => r.s.zone === 'short').length : ((usd ? total(idle, (r) => r.usd) / usd : idle.length / (rows.length || 1)) * 100);
    return { code, rows, usd, metric };
  });
}

// ── Count programme ───────────────────────────────────────────────────────────
export type CountEvery = Record<Abc, number>;
export const countEvery = (cfg: { count_days_a?: number | null; count_days_b?: number | null; count_days_c?: number | null } | null): CountEvery =>
  ({ A: cfg?.count_days_a ?? COUNT_EVERY.A, B: cfg?.count_days_b ?? COUNT_EVERY.B, C: cfg?.count_days_c ?? COUNT_EVERY.C });
export type CountCell = { n: number; never: number; days: number | null };
/** Average days since the last count, over the materials that were counted at least once. */
export function countCell(rows: Stock[], today: string): CountCell {
  const done = rows.filter((r) => r.counted);
  return { n: rows.length, never: rows.length - done.length, days: done.length ? total(done, (r) => daysBetween(r.counted!, today)) / done.length : null };
}
/** Due materials, warehouses in turn; inside a warehouse class A first, never counted first, then by value. */
export function countQueue(stock: Stock[], every: CountEvery, today: string): Stock[] {
  const by = new Map<string, Stock[]>();
  for (const s of stock) if (countDue(s.item.abc, s.counted ? daysBetween(s.counted, today) : null, every) <= 0) by.set(s.wh, [...(by.get(s.wh) ?? []), s]);
  const turn: { s: Stock; k: number }[] = [];
  for (const rows of by.values()) rows.sort((a, b) => a.item.abc.localeCompare(b.item.abc) || +!!a.counted - +!!b.counted || (b.usd ?? 0) - (a.usd ?? 0)).forEach((s, k) => turn.push({ s, k }));
  return turn.sort((a, b) => a.k - b.k).map((x) => x.s);
}
/** Working days (Monday to Friday) of the next two weeks, from tomorrow. */
export const workDays = (today: string, span = 14) => Array.from({ length: span }, (_, i) => addDays(today, i + 1)).filter((d) => ![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()));

// ── Pulse ─────────────────────────────────────────────────────────────────────
export type Move = { id: string; number: string; day: string; type: string; wh: string; to: string | null; lines: number; items: string[] | null; vendor: string | null; arrived: string | null; entered: string | null };
export const MOVE_TYPE: Record<string, string> = L({ receipt: 'Goods in', withdrawal: 'Goods out', transfer: 'Transfer', return: 'Return from site', vendor_return: 'Return to vendor', adjust: 'Correction', debit: 'Custody', project_in: 'Incoming from project' });
export const PULSE_DAYS = 44;
/** +1 goods in, −1 goods out, 0 neither (transfers and corrections). */
export const direction = (type: string) => (type === 'receipt' || type === 'return' || type === 'project_in' ? 1 : type === 'withdrawal' || type === 'vendor_return' ? -1 : 0);
export type Flow = { in: number; out: number };
export const flow = (rows: Move[]): Flow => ({ in: total(rows.filter((r) => direction(r.type) > 0), (r) => r.lines), out: total(rows.filter((r) => direction(r.type) < 0), (r) => r.lines) });
export type PulseDay = Flow & { day: string; rows: Move[] };
export function pulse(moves: Move[], today: string, days = PULSE_DAYS): PulseDay[] {
  const by = new Map<string, Move[]>();
  for (const m of moves) by.set(m.day, [...(by.get(m.day) ?? []), m]);
  return Array.from({ length: days }, (_, i) => { const day = addDays(today, i - days + 1), rows = by.get(day) ?? []; return { day, rows, ...flow(rows) }; });
}
/** Lines of an average day, counting only days with movement. */
export function averageDay(days: PulseDay[]): number { const busy = days.filter((d) => d.in + d.out > 0); return busy.length ? total(busy, (d) => d.in + d.out) / busy.length : 0; }
