import { addDays, dayDiff } from './claims';
import { fileLang, parseMoney, parseSmall } from './number';
import { low, readTable } from './paste';
import { L, tx } from './tx';

// Fabrication and erection (0163): pure calculations, no I/O.

export type Kind = 'steel' | 'precast' | 'spool';
export const KINDS: Kind[] = ['steel', 'precast', 'spool'];
export const KIND_NAME: Record<Kind, string> = L({ steel: 'Structural steel', precast: 'Precast concrete', spool: 'Pipe spools' });
/** The last step that is done. */
export type Stage = 'todo' | 'cut' | 'made' | 'checked' | 'coated' | 'sent' | 'site' | 'set';
const STAGES: Stage[] = ['todo', 'cut', 'made', 'checked', 'coated', 'sent', 'site', 'set'];
/** What a piece waits for: the columns of the board, from the first cut to the crane. */
export type Wait = 'begin' | 'making' | 'inspect' | 'paint' | 'ready' | 'road' | 'site' | 'set';
export const WAITS: Wait[] = ['begin', 'making', 'inspect', 'paint', 'ready', 'road', 'site', 'set'];
export const WAIT_NAME: Record<Wait, string> = L({ begin: 'Not begun', making: 'Being made', inspect: 'Waits for inspection', paint: 'Waits for paint', ready: 'Ready to ship', road: 'On the road', site: 'On site', set: 'Erected' });
/** The same inside a sentence: "K-12 is missing (still in the yard)". */
export const WAIT_SAYS: Record<Wait, string> = L({ begin: 'work on it has not begun', making: 'still being made', inspect: 'waits for inspection', paint: 'waits for paint', ready: 'still in the yard of the shop', road: 'on the road', site: 'on site', set: 'erected' });
export const waitOf = (stage: Stage, coat: boolean): Wait => (stage === 'checked' ? (coat ? 'paint' : 'ready') : ({ todo: 'begin', cut: 'making', made: 'inspect', coated: 'ready', sent: 'road', site: 'site', set: 'set' } as const)[stage]);
export const stagesOf = (l: { has_cut: boolean; has_coat: boolean }): Stage[] => STAGES.filter((s) => (s !== 'cut' || l.has_cut) && (s !== 'coated' || l.has_coat));

export type Step = Stage | 'back' | 'fix' | 'fixed' | 'rev' | 'missing';
const STEP: Record<Step, string> = L({ todo: 'Entered', cut: 'Cut to size', made: 'Made', checked: 'Inspected, in order', coated: 'Painted', sent: 'Left the shop', site: 'Arrived on site', set: 'Erected', back: 'Taken one step back', fix: 'Needs correction', fixed: 'Correction released', rev: 'Follows the new revision', missing: 'Was not on the truck' });
const CAST = L({ made: 'Cast' }) as Record<string, string>;
export const stepName = (s: Step, kind?: Kind) => (s === 'made' && kind === 'precast' ? CAST.made : STEP[s]);

/** A correction as it is shown: the database itself writes this one line, when a piece was not on the truck that should have brought it. */
export const fixText = (t: string | null) => { const m = t?.match(/^Not on load (\S+)$/); return m ? tx('Not on load {n}', { n: m[1] }) : t; };

export type Lot = { id: string; project_id: string; number: string; title: string; kind: Kind; has_cut: boolean; has_coat: boolean; vendor_id: string | null; po_id: string | null; due_on: string | null; note: string | null; closed_on: string | null };
export type Zone = { id: string; project_id: string; name: string; crane_on: string | null; per_day: number | null; crane_id: string | null; activity_id: string | null; location_id: string | null; note: string | null };
export type Load = { id: string; project_id: string; number: string; planned_on: string | null; plate: string | null; driver: string | null; truck_id: string | null; sent_on: string | null; arrived_on: string | null; note: string | null };
export type Piece = {
  id: string; project_id: string; lot_id: string; zone_id: string | null; load_id: string | null; mark: string; seq: number | null; name: string | null; size: string | null; weight_kg: number | null; document_id: string | null; line: string | null; stage: Stage; stage_on: string | null; fix: string | null; fix_on: string | null;
  note: string | null; token: string; lot_number: string; lot_title: string; kind: Kind; has_cut: boolean; has_coat: boolean; zone_name: string | null; crane_on: string | null; doc_number: string | null; doc_title: string | null; made_rev: string | null; valid_rev: string | null; valid_on: string | null; load_number: string | null; sent_on: string | null;
  arrived_on: string | null; next: Stage | null; ready: boolean; old: boolean;
};
export type Move = { id: string; piece_id: string; step: Step; on_day: string; load_id: string | null; note: string | null; by_user: string | null; at: string };

// ── Shop jobs ──
export type BoardRow = { lot_id: string; stage: Stage; n: number; kg: number; fixes: number; olds: number; since: string | null };
export type Cell = { n: number; kg: number; since: string | null };
export type LotSum = { n: number; kg: number; at: Partial<Record<Wait, Cell>>; shop: number; unseen: number; fixes: number; olds: number };
/** The pieces of one job by what they wait for. shop: still owed by the shop · unseen: not inspected yet. */
export function lotSum(l: Pick<Lot, 'id' | 'has_coat'>, rows: BoardRow[]): LotSum {
  const out: LotSum = { n: 0, kg: 0, at: {}, shop: 0, unseen: 0, fixes: 0, olds: 0 };
  for (const r of rows) {
    if (r.lot_id !== l.id) continue;
    const w = waitOf(r.stage, l.has_coat);
    out.at[w] = { n: r.n, kg: r.kg, since: r.since }; out.n += r.n; out.kg += r.kg; out.fixes += r.fixes; out.olds += r.olds;
    if (['begin', 'making', 'inspect', 'paint'].includes(w)) out.shop += r.n;
    if (['begin', 'making', 'inspect'].includes(w)) out.unseen += r.n;
  }
  return out;
}
export type Pace = { lot_id: string; n: number; first_on: string };
/** The day on which the last piece passes the inspection at the pace of the last four weeks. Null: nothing was finished in that time, or nothing is left. */
export function lastPiece(unseen: number, pace: Pace | undefined, today: string): string | null {
  if (!unseen || !pace?.n) return null;
  const days = Math.min(28, Math.max(7, dayDiff(pace.first_on, today) + 1));
  return addDays(today, Math.ceil((unseen * days) / pace.n));
}
export type LotState = 'closed' | 'empty' | 'done' | 'late' | 'slow' | 'still' | 'ok' | 'open';
/** late: its last day has passed · slow: at this pace it will pass · still: nothing was finished in four weeks and the day is near · open: nobody entered a last day. */
export function lotState(l: Pick<Lot, 'closed_on' | 'due_on'>, s: LotSum, pace: Pace | undefined, today: string): { state: LotState; ends: string | null; days: number } {
  const ends = lastPiece(s.unseen, pace, today), at = (state: LotState, days = 0) => ({ state, ends, days });
  if (l.closed_on) return at('closed');
  if (!s.n) return at('empty');
  if (!s.shop) return at('done');
  if (!l.due_on) return at('open');
  if (l.due_on < today) return at('late', dayDiff(l.due_on, today));
  if (ends && ends > l.due_on) return at('slow', dayDiff(l.due_on, ends));
  if (!ends && s.unseen && l.due_on <= addDays(today, 28)) return at('still', dayDiff(today, l.due_on));
  return at('ok', dayDiff(today, l.due_on));
}

// ── Erection zones ──
export type ZoneSum = {
  zone_id: string; total: number; kg: number; set_n: number; set_kg: number; here_n: number; here_kg: number; road_n: number; ready_n: number; shop_n: number; fix_n: number; row_n: number; row_kg: number; gap_id: string | null; gap_mark: string | null; gap_stage: Stage | null; gap_fix: string | null; last_set: string | null; owed_on: string | null;
};
export type Verdict = 'empty' | 'done' | 'go' | 'part' | 'wait';
/** May the crane come? go: everything that is left lies on site · part: it works until it reaches the first missing piece · wait: the very next piece is missing. */
export const verdict = (z: ZoneSum | undefined): Verdict => (!z?.total ? 'empty' : z.set_n === z.total ? 'done' : !z.gap_id ? 'go' : z.row_n > 0 ? 'part' : 'wait');
export const VERDICT_NAME: Record<Verdict, string> = L({ empty: 'No piece yet', done: 'Erected', go: 'The crane can come', part: 'The crane can begin', wait: 'The crane would wait' });
/** Days of work for the crane, in halves; null when nobody said how many pieces it sets in a day. */
export const craneDays = (pieces: number, perDay: number | null) => (perDay && perDay > 0 ? Math.ceil((pieces / perDay) * 2) / 2 : null);
/** The pieces that are neither set nor lying on site in order. */
export const missing = (z: ZoneSum) => z.total - z.set_n - z.here_n;
/** Where the first missing piece is; gap_stage counts a finished piece as painted, so paint never plays a part here. */
export const gapWait = (z: ZoneSum): Wait => waitOf(z.gap_stage ?? 'todo', true);

export const tonnes = (kg: number) => Math.round(kg / 100) / 10;

// ── A parts list pasted from Excel ──
export type PieceRow = { mark: string; qty?: number; name?: string; size?: string; weight?: number; seq?: number; zone?: string; drawing?: string; line?: string; note?: string };
const TITLES: [keyof PieceRow, RegExp][] = [
  ['mark', /^((piece|part|assembly|erection|spool)?\s*(mark|no|number)|piece|assembly|spool|poz|poz no|marka|parça|parça no|parça markası|eleman|eleman no|montaj no|spul|spul no)\.?$/],
  ['qty', /^(qty|quantity|pcs|pieces|adet|miktar|sayı)\.?$/], ['name', /^(name|description|type|ad|adı|tanım|cins|cinsi|tip|tipi)$/], ['size', /^(size|profile|section|dimensions?|profil|kesit|ölçü|boyut|ebat|çap)$/],
  ['weight', /^((unit|piece)?\s*(weight|mass)|kg|(birim|adet)?\s*ağırlı(k|ğı))\s*(\(?\s*(kg|t|ton|tons|tonnes?)\s*\)?)?$/], ['seq', /^(seq|sequence|(erection )?order|sıra|sıra no|(montaj )?sırası)\.?$/], ['zone', /^((erection )?zone|area|axis|phase|(montaj )?bölge(si)?|aks|faz|alan)$/],
  ['drawing', /^((shop )?drawing|dwg|(imalat )?(çizimi?|resmi?|resim)|pafta)(\s*(no|number|numarası))?\.?$/], ['line', /^(line|line no|iso|isometric|hat|hat no|izometri|izometrik)\.?$/], ['note', /^(notes?|remarks?|not|notlar|açıklama)$/],
];
/** Rows of a parts list copied from Excel. The titles decide the columns; without titles: mark, quantity, name, size, weight, order, zone, drawing. Weights are of one piece, in kg unless the title says tonnes. */
export function parsePieces(text: string): { rows: PieceRow[]; skipped: number; error?: string } {
  const { head, titled, lines } = readTable(text, TITLES), lang = fileLang(text), rows: PieceRow[] = [];
  if (!lines.length) return { rows, skipped: 0, error: tx('Paste the rows of the list first.') };
  if (titled && !head.includes('mark')) return { rows, skipped: 0, error: tx('The list needs a column with the mark of the piece.') };
  const cols: (keyof PieceRow | undefined)[] = titled ? head : ['mark', 'qty', 'name', 'size', 'weight', 'seq', 'zone', 'drawing'], first = text.replace(/\r/g, '').split('\n').find((l) => l.trim()) ?? '';
  const tons = titled && low((first.includes('\t') ? first.split('\t') : first.split(';'))[head.indexOf('weight')] ?? '').some((x) => /(^|[\s(])(t|ton|tons|tonnes?)\)?$/.test(x));
  let skipped = 0;
  for (const [i, cells] of lines.entries()) {
    const r: PieceRow = { mark: '' }, n = i + (titled ? 2 : 1);
    for (const [j, c] of cells.entries()) {
      const k = cols[j];
      if (!k || !c) continue;
      if (k === 'qty' || k === 'seq') {
        const v = parseMoney(c, lang);
        if (v === null || !Number.isInteger(v)) return { rows: [], skipped: 0, error: tx('Row {n}: "{v}" is not a whole number.', { n, v: c }) };
        r[k] = v;
      } else if (k === 'weight') {
        // Weights in tonnes carry three decimals, so there "1,250" is one and a quarter tonnes
        const s = c.replace(/\s|kg|ton|t$/gi, ''), v = tons ? parseSmall(s) : parseMoney(s, lang);
        if (v === null || !(v >= 0)) return { rows: [], skipped: 0, error: tx('Row {n}: "{v}" is not a weight.', { n, v: c }) };
        r.weight = Math.round((tons ? v * 1000 : v) * 100) / 100;
      } else r[k] = c;
    }
    if (r.mark && !low(r.mark).some((x) => /^(toplam|total|genel toplam)\b/.test(x))) rows.push(r); else skipped++;
  }
  return rows.length ? { rows, skipped } : { rows, skipped, error: tx('No row with a mark was found.') };
}
