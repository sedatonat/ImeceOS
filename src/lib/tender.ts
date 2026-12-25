// Tender and estimating (0141): the dates of a bid, the decision to bid, the price of a bill and what past tenders teach.
import { tx, L } from './tx';
import { dayDiff } from './claims';
import { parseNumber } from './number';

export type Stage = 'lead' | 'preparing' | 'submitted' | 'won' | 'lost' | 'declined';
export const STAGES: Stage[] = ['lead', 'preparing', 'submitted', 'won', 'lost', 'declined'];
export const STAGE_NAME = L({ lead: 'Lead', preparing: 'Preparing bid', submitted: 'Bid submitted', won: 'Won', lost: 'Lost', declined: 'We did not bid' }) as Record<Stage, string>;
export const STAGE_TONE: Record<Stage, 'muted' | 'warn' | 'info' | 'ok' | 'danger'> = { lead: 'muted', preparing: 'warn', submitted: 'info', won: 'ok', lost: 'danger', declined: 'muted' };
export const KIND_NAME = L({ public: 'Public tender', invited: 'By invitation', private: 'Private client', negotiated: 'Negotiated' }) as Record<string, string>;
export const WORK_NAME = L({ building: 'Building', infrastructure: 'Infrastructure', energy: 'Energy', industrial: 'Industrial plant', marine: 'Port and marine', other: 'Other' }) as Record<string, string>;
export const TASK_KIND = L({ paper: 'Paper', bond: 'Guarantee', price: 'Price', visit: 'Site visit', method: 'Method and programme', other: 'Other' }) as Record<string, string>;
export const NOTE_KIND = L({ assumption: 'Assumption', exclusion: 'Not included', promise: 'Promise to the client', risk: 'Risk' }) as Record<string, string>;
export const REASON = L({ price: 'Price', terms: 'Contract terms', finance: 'Finance', qualification: 'Qualification', time: 'Time', client: 'Decision of the client', other: 'Other' }) as Record<string, string>;
export const SOURCE = L({ own_rate: 'Our own production', purchase: 'Past purchase', quote: 'Quote', estimate: 'Estimate' }) as Record<string, string>;

export type Tender = {
  id: string; title: string; client: string; contact: string | null; stage: Stage; amount: number | null; currency: string; probability: number; due_date: string | null; note: string | null; lost_reason: string | null; created_by: string | null; created_at: string;
  kind: string | null; work_type: string | null; country: string | null; place: string | null; lead_id: string | null; docs_on: string | null; visit_on: string | null; questions_by: string | null; opens_on: string | null; valid_until: string | null; starts_on: string | null; duration_days: number | null; bond_amount: number | null;
  scores: Record<string, number>; decision: 'open' | 'go' | 'no_go'; decided_by: string | null; decided_on: string | null; decision_note: string | null;
  labour_rate: number | null; overhead_pct: number; risk_pct: number; profit_pct: number;
  result_on: string | null; reason: string | null; bidders: number | null; our_rank: number | null; winner: string | null; winner_amount: number | null; lesson: string | null; project_id: string | null; handed_over_on: string | null; handed_over_by: string | null;
  tasks: number; tasks_done: number; tasks_late: number; papers_lapsing: number; items: number; unpriced: number; direct: number | null;
};
export const isOpen = (s: Stage) => s === 'lead' || s === 'preparing' || s === 'submitted';

// ── To bid or not ──
/** Eight questions, 1 to 5. The heavy ones (weight 3) can stop a bid on their own. */
export const QUESTIONS: { k: string; w: number; q: string; low: string; high: string }[] = L([
  { k: 'payer', w: 3, q: 'Does this client pay on time?', low: 'Unknown, or pays late', high: 'Has always paid us on time' },
  { k: 'funds', w: 3, q: 'Is the money for the job ready?', low: 'No proof', high: 'Budget or loan confirmed' },
  { k: 'margin', w: 3, q: 'Can we earn on this job?', low: 'Only at a loss', high: 'Healthy profit' },
  { k: 'terms', w: 2, q: 'Can we live with the contract?', low: 'Heavy penalties, no advance', high: 'Balanced, with an advance' },
  { k: 'capacity', w: 2, q: 'Are people and machines free?', low: 'All busy', high: 'Free on those dates' },
  { k: 'experience', w: 2, q: 'Have we done this kind of work?', low: 'First time', high: 'Several times' },
  { k: 'ground', w: 2, q: 'Do we know the place and its risks?', low: 'Large unknowns', high: 'Seen and studied' },
  { k: 'rivals', w: 1, q: 'Do we have an edge over the others?', low: 'Many, cheaper than us', high: 'Few, and we are ahead' },
]);
export type Advice = 'go' | 'talk' | 'no_go';
/** 0 to 100 from the answers given so far, and what they suggest. The person decides; six answers are the least for a suggestion. */
export function scoreOf(scores: Record<string, number>): { value: number | null; answered: number; weak: string[]; advice: Advice | null } {
  let sum = 0, weight = 0, answered = 0; const weak: string[] = [];
  for (const x of QUESTIONS) {
    const s = Number(scores?.[x.k]);
    if (!(s >= 1 && s <= 5)) continue;
    answered++; sum += x.w * ((s - 1) / 4); weight += x.w;
    if (x.w === 3 && s === 1) weak.push(x.k);
  }
  const value = weight ? Math.round((sum / weight) * 100) : null;
  return { value, answered, weak, advice: value === null || answered < 6 ? null : weak.length > 1 || value < 40 ? 'no_go' : value >= 60 && !weak.length ? 'go' : 'talk' };
}

// ── Dates ──
export type Mark = { k: 'visit' | 'questions' | 'bid' | 'opening' | 'validity'; on: string; label: string };
export function marksOf(t: Pick<Tender, 'visit_on' | 'questions_by' | 'due_date' | 'opens_on' | 'valid_until' | 'stage'>): Mark[] {
  const all: [Mark['k'], string | null, string][] = [['visit', t.visit_on, tx('Site visit')], ['questions', t.questions_by, tx('Last day for questions')], ['bid', t.due_date, tx('Bid day')], ['opening', t.opens_on, tx('Opening of the bids')], ['validity', t.valid_until, tx('Our offer ends')]];
  return all.filter((m): m is [Mark['k'], string, string] => !!m[1]).map(([k, on, label]) => ({ k, on, label }));
}

/** The papers and jobs of almost every bid, with the day each has to be ready (days before the bid). */
export const usualTasks = (kind: string | null): { kind: string; title: string; before: number }[] => {
  const pub = kind === 'public' || !kind;
  return ([
    ['visit', 'Site visit and photos', 21], ['price', 'Quotes of the large items', 14], ['paper', 'Certificate of similar work completed', 10], ['paper', 'Balance sheet and turnover statement', 10],
    ...(pub ? [['paper', 'No tax debt letter', 5], ['paper', 'No social security debt letter', 5], ['paper', 'Signature circular and trade registry gazette', 7]] : [['paper', 'Company presentation and references', 10], ['paper', 'Letter of the bank on our means', 7]]),
    ['method', 'Method statement', 8], ['method', 'Work programme of the bid', 8], ['method', 'List of key people and machines', 8], ['price', 'Price reviewed by management', 3], ['bond', 'Bid bond', 3], ['other', 'File checked by a second person', 1],
  ] as [string, string, number][]).map(([k, title, before]) => ({ kind: k, title: tx(title), before }));
};

// ── Price ──
export type Item = { id: string; sort: number; code: string | null; section: string | null; description: string; unit: string | null; qty: number; work_code: string | null; labour_hours: number | null; material: number | null; machine: number | null; subcontract: number | null; source: string | null; source_note: string | null };
export type Rates = { labour_rate: number | null; overhead_pct: number; risk_pct: number; profit_pct: number };
const n = (v: number | string | null | undefined) => Number(v ?? 0);
export const isPriced = (i: Pick<Item, 'labour_hours' | 'material' | 'machine' | 'subcontract'>) => [i.labour_hours, i.material, i.machine, i.subcontract].some((v) => v !== null && v !== undefined);
/** Our own cost of one unit, before general costs, risk and profit. */
export const unitCost = (i: Pick<Item, 'labour_hours' | 'material' | 'machine' | 'subcontract'>, r: Pick<Rates, 'labour_rate'>) => n(i.labour_hours) * n(r.labour_rate) + n(i.material) + n(i.machine) + n(i.subcontract);
/** From our direct cost to the price in the offer: general costs and risk are shares of the direct cost, profit is a share of all of it. */
export const factorOf = (r: Rates) => (1 + (n(r.overhead_pct) + n(r.risk_pct)) / 100) * (1 + n(r.profit_pct) / 100);
export function totalsOf(items: Item[], r: Rates) {
  const t = { labour: 0, material: 0, machine: 0, subcontract: 0, direct: 0, overhead: 0, risk: 0, cost: 0, profit: 0, bid: 0, hours: 0, unpriced: 0 };
  for (const i of items) {
    const q = n(i.qty);
    if (!isPriced(i)) t.unpriced++;
    t.hours += q * n(i.labour_hours); t.labour += q * n(i.labour_hours) * n(r.labour_rate); t.material += q * n(i.material); t.machine += q * n(i.machine); t.subcontract += q * n(i.subcontract);
  }
  t.direct = t.labour + t.material + t.machine + t.subcontract;
  t.overhead = (t.direct * n(r.overhead_pct)) / 100; t.risk = (t.direct * n(r.risk_pct)) / 100; t.cost = t.direct + t.overhead + t.risk; t.profit = (t.cost * n(r.profit_pct)) / 100; t.bid = t.cost + t.profit;
  return t;
}
const cents = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
/** One line of the offer: the unit price the client sees is rounded first, then multiplied, so that the printed bill adds up. */
export const offerLine = (i: Item, r: Rates) => { const price = cents(unitCost(i, r) * factorOf(r)); return { price, amount: cents(n(i.qty) * price) }; };
export const offerTotal = (items: Item[], r: Rates) => cents(items.reduce((a, i) => a + offerLine(i, r).amount, 0));
/** The few lines that carry the price: sorted by amount until `share` of the total is reached. */
export function heavyItems(items: Item[], r: Rates, share = 0.8): Set<string> {
  const v = items.map((i) => [i.id, n(i.qty) * unitCost(i, r)] as const).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]), all = v.reduce((a, x) => a + x[1], 0), out = new Set<string>();
  let sum = 0;
  for (const [id, x] of v) { if (sum >= all * share) break; out.add(id); sum += x; }
  return out;
}

export type NewItem = { code: string | null; section: string | null; description: string; unit: string | null; qty: number };
const HEAD: [keyof NewItem, RegExp][] = [['description', /açıklama|tanım|imalat|iş kalem|cinsi|nev[iî]|yapılacak iş|işin adı|description|work item|item name|scope/i], ['unit', /^(ölçü )?birim(i)?$|^unit$|^uom$|^ölçü|^br\.?$/i], ['qty', /miktar|metraj|qty|quantity/i], ['code', /^(sıra|poz|no|sn|s\. ?no|item|code|ref|pos)/i]];
/** A title may be in capitals of either language: İŞİN CİNSİ, DESCRIPTION. */
const titled = (re: RegExp, c: string) => re.test(c) || re.test(c.toLocaleLowerCase('tr'));
/** Reads a bill copied from Excel. Columns are found from their titles; without titles: number, description, unit, quantity. A line with text only starts a section. */
export function parseBill(text: string, lang: 'tr' | 'en' = 'tr'): { items: NewItem[]; skipped: { line: number; text: string }[] } {
  const rows = text.replace(/\r/g, '').split('\n').map((l) => l.split(l.includes('\t') ? '\t' : ';').map((c) => c.trim().replace(/^"|"$/g, '')));
  const items: NewItem[] = [], skipped: { line: number; text: string }[] = [];
  let col: Partial<Record<keyof NewItem, number>> | null = null, section: string | null = null;
  rows.forEach((cells, at) => {
    const full = cells.filter(Boolean);
    if (!full.length) return;
    if (!col && !items.length) {
      const m: Partial<Record<keyof NewItem, number>> = {};
      for (const [k, re] of HEAD) { const i = cells.findIndex((c, j) => titled(re, c) && !Object.values(m).includes(j)); if (i >= 0) m[k] = i; }
      if (m.description !== undefined && m.qty !== undefined) { col = m; return; }
    }
    const isNum = (c?: string) => { const v = parseNumber(c, lang); return v !== null && !Number.isNaN(v) ? v : null; };
    let code: string | null = null, description = '', unit: string | null = null, qty: number | null = null;
    if (col) { const g = (k: keyof NewItem) => (col![k] === undefined ? '' : cells[col![k]!] ?? ''); code = g('code') || null; description = g('description'); unit = g('unit') || null; qty = isNum(g('qty')); }
    else {
      // The description is the longest text; the unit is the short text after it, the quantity the first number after that.
      const d = cells.reduce((b, c, i) => (isNum(c) === null && c.length > (cells[b] ?? '').length ? i : b), cells.findIndex((c) => isNum(c) === null));
      if (d < 0) { skipped.push({ line: at + 1, text: full.join(' ').slice(0, 80) }); return; }
      description = cells[d]; code = cells.slice(0, d).filter(Boolean).pop() ?? null;
      for (const c of cells.slice(d + 1)) { const v = isNum(c); if (v === null) { if (c && !unit) unit = c; } else if (qty === null) qty = v; }
    }
    if (!description) { skipped.push({ line: at + 1, text: full.join(' ').slice(0, 80) }); return; }
    if (qty === null) { if (!unit) section = [code, description].filter(Boolean).join(' ').slice(0, 120); else skipped.push({ line: at + 1, text: description.slice(0, 80) }); return; }
    items.push({ code: code?.slice(0, 40) ?? null, section, description: description.slice(0, 500), unit: unit?.slice(0, 20) ?? null, qty });
  });
  return { items, skipped };
}
/** What to look for among past purchases: the first words that say something. */
export const searchWords = (d: string) => d.replace(/[^\p{L}\p{N}Ø.\s-]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 && !/^(ve|ile|için|the|and|for|with|yapılması|temini|montajı|işleri|adet)$/i.test(w)).slice(0, 2).join(' ');
export const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

/** "M2", "m²" and "M²" are one unit. A side without a unit takes every figure. */
const unitKey = (u: string | null | undefined) => (u ?? '').trim().toLowerCase().replace('²', '2').replace('³', '3').replace(/^(mt|metre|mtül)$/, 'm').replace(/^tn$/, 'ton');
export const sameUnit = (a: string | null | undefined, b: string | null | undefined) => { const x = unitKey(a), y = unitKey(b); return !x || !y || x === y; };

// ── What past tenders teach ──
export type Won = { key: string; bids: number; won: number; pct: number; value: number };
/** Won against won plus lost, by any property. Tenders we did not enter are not counted. */
export function winBy(list: Tender[], of: (t: Tender) => string | null, value: (t: Tender) => number): Won[] {
  const m = new Map<string, Won>();
  for (const t of list) {
    if (t.stage !== 'won' && t.stage !== 'lost') continue;
    const key = of(t) ?? '—', w = m.get(key) ?? { key, bids: 0, won: 0, pct: 0, value: 0 };
    w.bids++; if (t.stage === 'won') { w.won++; w.value += value(t); }
    m.set(key, w);
  }
  return [...m.values()].map((w) => ({ ...w, pct: Math.round((w.won / w.bids) * 100) })).sort((a, b) => b.bids - a.bids || b.pct - a.pct);
}
/** How far above the winner we were, in percent; null when their price is not known. */
export const gapOf = (t: Pick<Tender, 'amount' | 'winner_amount'>) => (t.amount && t.winner_amount ? ((Number(t.amount) - Number(t.winner_amount)) / Number(t.winner_amount)) * 100 : null);

/** The next thing to do for a tender, in one line. */
export function nextStep(t: Tender, today: string): string {
  if (t.stage === 'lead') return t.decision === 'open' ? tx('Decide whether we bid') : tx('Start preparing the bid');
  if (t.stage === 'preparing') return t.due_date && t.due_date < today ? tx('The bid day has passed: enter what happened') : tx('Get the file ready');
  if (t.stage === 'submitted') return t.valid_until && t.valid_until < today ? tx('Our offer has ended: extend it or close the file') : tx('Wait for the result');
  if (t.stage === 'won') return t.handed_over_on ? tx('With the project') : tx('Hand over to the project');
  if (t.stage === 'lost') return t.lesson ? tx('Closed') : tx('Write down what we learned');
  return tx('Closed');
}
export const daysLeft = (on: string | null, today: string) => (on ? dayDiff(today, on) : null);
