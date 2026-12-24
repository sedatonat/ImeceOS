// The weld log: how far each joint is, and the tests a welder's joints still owe (server + client, no I/O here).
// The state of a joint and the number of owed tests are decided in the database (v_qc_welds, v_qc_weld_lots, 0143).
import { parseNumber } from './number';
import { readDay, readTable } from './paste';
import { L, tx } from './tx';
import type { Tone } from '@/components/ui';

export type WState = 'planned' | 'visual' | 'repair' | 'test' | 'ok';
export type Method = 'RT' | 'UT' | 'PT' | 'MT';
export type Weld = {
  id: string; project_id: string; system_id: string | null; class_id: string | null; line: string; number: string; kind: 'butt' | 'fillet' | 'socket'; shop: boolean; size_inch: number | null; thick_mm: number | null; material: string | null; wps: string | null;
  welder_id: string | null; welded_on: string | null; visual: 'pass' | 'fail' | null; visual_on: string | null; repairs: number; repaired_on: string | null; repair_welder_id: string | null; note: string | null; class_code: string | null; method: Method | null; pct: number | null; extra: number | null;
  tested: boolean; failed: boolean; last_on: string | null; last_report: string | null; last_defect: string | null; state: WState;
};
export type Lot = { project_id: string; class_id: string; welder_id: string; class_code: string; method: Method; pct: number; extra: number; welded: number; tested: number; failed: number; required: number; owed: number; last_on: string };
export type WeldClass = { id: string; project_id: string; code: string; name: string | null; method: Method; pct: number; extra: number };
export type Welder = { id: string; stamp: string; name: string; vendor_id: string | null; methods: string | null; cert_no: string | null; cert_until: string | null; active: boolean };

export const WSTATES: WState[] = ['planned', 'visual', 'repair', 'test', 'ok'];
export const WSTATE_NAME: Record<WState, string> = L({ planned: 'Not welded yet', visual: 'To be looked at', repair: 'To be repaired', test: 'Has to be tested', ok: 'Accepted' });
export const WSTATE_TONE: Record<WState, Tone> = { planned: 'muted', visual: 'warn', repair: 'danger', test: 'gold', ok: 'ok' };
export const METHOD_NAME: Record<Method, string> = L({ RT: 'X-ray', UT: 'Ultrasound', PT: 'Dye penetrant', MT: 'Magnetic particle' });
export const WKIND_NAME: Record<Weld['kind'], string> = L({ butt: 'Butt weld', fillet: 'Fillet weld', socket: 'Socket weld' });

/** The lots of one class together: how much is tested against what must be tested. */
export function byClass(lots: Lot[]) {
  const by = new Map<string, { class_id: string; code: string; method: Method; pct: number; welded: number; required: number; tested: number; failed: number; owed: number }>();
  for (const l of lots) {
    const r = by.get(l.class_id) ?? { class_id: l.class_id, code: l.class_code, method: l.method, pct: Number(l.pct), welded: 0, required: 0, tested: 0, failed: 0, owed: 0 };
    r.welded += l.welded; r.required += l.required; r.tested += l.tested; r.failed += l.failed; r.owed += l.owed;
    by.set(l.class_id, r);
  }
  return [...by.values()].sort((a, b) => b.owed - a.owed || a.code.localeCompare(b.code, 'tr', { numeric: true }));
}
/** The extra tests in a lot that come from failures, not from the percentage. */
export const penalty = (l: Pick<Lot, 'welded' | 'pct' | 'required'>) => Math.max(0, l.required - Math.ceil((l.welded * Number(l.pct)) / 100));
/** Share of the first tests that failed. */
export const failRate = (l: { tested: number; failed: number }) => (l.tested ? (l.failed / l.tested) * 100 : null);

export type WeldRow = { line?: string; number?: string; size_inch?: number; thick_mm?: number; class?: string; system?: string; welder?: string; welded_on?: string; material?: string; wps?: string; kind?: Weld['kind'] };
const TITLES: [keyof WeldRow, RegExp][] = [
  ['line', /^(line|line no|iso|isometric|spool|drawing|hat|hat no|izometri|izometrik|spul|çizim)\.?$/], ['number', /^(joint|joint no|weld|weld no|no|kaynak|kaynak no|birleşim|birleşim no|dikiş|dikiş no)\.?$/], ['size_inch', /^(size|dia|diameter|inch|nps|çap|inç|çap \(inç\))$/],
  ['thick_mm', /^(thickness|thk|wall|et|et kalınlığı|kalınlık)( \(?mm\)?)?$/], ['class', /^(class|weld class|pipe class|sınıf|boru sınıfı|kaynak sınıfı)$/], ['system', /^(system|sistem|sistem kodu)$/], ['welder', /^(welder|welder no|stamp|kaynakçı|kaynakçı no|kaynakçı kodu|damga)$/],
  ['welded_on', /^(welded|weld date|date|welded on|kaynak tarihi|tarih|kaynatıldı)$/], ['material', /^(material|malzeme|malzeme cinsi)$/], ['wps', /^wps( no)?$/], ['kind', /^(type|kind|tip|tür|kaynak tipi)$/],
];
const KINDS: [Weld['kind'], RegExp][] = [['socket', /^(sw|socket|soket)/i], ['fillet', /^(fw|fillet|köşe)/i], ['butt', /^(bw|butt|alın)/i]];
/** Joints copied from Excel. The title row decides the columns; without titles: line, joint, size, class, welder, day. */
export function parseWelds(text: string): { rows: WeldRow[]; skipped: number; error?: string } {
  const { head, titled, lines } = readTable(text, TITLES);
  if (!lines.length) return { rows: [], skipped: 0, error: tx('Paste the rows of the list first.') };
  if (titled && (!head.includes('line') || !head.includes('number'))) return { rows: [], skipped: 0, error: tx('The list needs a column for the line and one for the joint number.') };
  const cols: (keyof WeldRow | undefined)[] = titled ? head : ['line', 'number', 'size_inch', 'class', 'welder', 'welded_on'], rows: WeldRow[] = [];
  let skipped = 0;
  for (const cells of lines) {
    const r: WeldRow = {};
    cells.forEach((c, i) => {
      const k = cols[i];
      if (!k || !c) return;
      if (k === 'size_inch' || k === 'thick_mm') { const n = parseNumber(c.replace(/["”″]|mm|inch|inç/gi, '')); if (n && n > 0) r[k] = n; }
      else if (k === 'welded_on') { const d = readDay(c); if (d) r.welded_on = d; }
      else if (k === 'kind') { const f = KINDS.find(([, re]) => re.test(c)); if (f) r.kind = f[0]; }
      else r[k] = c;
    });
    if (r.line && r.number) rows.push(r); else skipped++;
  }
  return rows.length ? { rows, skipped } : { rows, skipped, error: tx('No row with a line and a joint number was found.') };
}
