import { askForCode, codeStates, CODE_SOURCE, type CodeAnswer } from './material-code';
import { materialText } from './material-text';
import { tx } from './tx';

/*
 * Spreadsheet of stock codes. A code that is not in the list yet has to come from malzemekodu.com: a row with such a code
 * is loaded only if the site knows it, a row without a code gets one from its description, size and color.
 */
/** Rows without a code in one file; each of them is a question to the site. */
export const MAX_ASKED = 40;
const AT_ONCE = 4, STATES_AT_ONCE = 100;

type Row = Record<string, any>;
type Checked = { rows: Row[]; errors: string[]; leftOut: string[] };
const line = (i: number, errors: string) => tx('Row {n}: {errors}', { n: i + 2, errors });

function problem(a: Exclude<CodeAnswer, { status: 'ready' }>): string {
  if (a.status === 'failed') return a.message;
  if (a.status === 'unknown') return tx('This material was not recognised. Write its name more clearly, with its type and size.');
  if (a.need === 'product') return tx('Several materials have this name: {names}.', { names: a.products.slice(0, 3).join(' / ') });
  if (a.need === 'details') return tx('Missing: {names}.', { names: a.details.map((d) => d.name).join(', ') });
  return tx('This material has no code yet and was not fully understood. Ask for its code with Add.');
}

/**
 * `known`: codes that are in the list already; their rows only change what stands next to the code.
 * `units`: units of this company. With any error nothing may be loaded.
 */
export async function codesFromSite(records: Row[], known: Set<string>, units: Set<string>, company: string): Promise<Checked> {
  const rows = records.map((r) => ({ ...r })) as Row[], errors: string[] = [], leftOut: string[] = [];
  const bare = rows.flatMap((r, i) => (r.code ? [] : [i])), foreign = rows.flatMap((r, i) => (r.code && !known.has(r.code) ? [i] : []));
  if (bare.length > MAX_ASKED) return { rows, errors: [tx('At most {n} rows without a code can be uploaded at once.', { n: MAX_ASKED })], leftOut };

  const wellFormed = [...new Set(foreign.map((i) => rows[i].code as string).filter((c) => /^[0-9A-Z]{7}$/.test(c)))];
  const states = new Map<string, string>();
  for (let i = 0; i < wellFormed.length; i += STATES_AT_ONCE) {
    const part = await codeStates(wellFormed.slice(i, i + STATES_AT_ONCE));
    if (!part.states) return { rows, errors: [part.error!], leftOut };
    part.states.forEach((state, code) => states.set(code, state));
  }
  for (const i of foreign) {
    const state = states.get(rows[i].code);
    if (state === 'approved' || state === 'draft') Object.assign(rows[i], { status: state, attributes: { source: CODE_SOURCE } });
    else errors.push(line(i, tx('{code} is not a code of malzemekodu.com. Leave the code empty; it comes by itself.', { code: rows[i].code })));
  }
  if (errors.length) return { rows, errors, leftOut }; // no new code is made for a file that is refused anyway

  const found = new Map<number, string>();
  for (let i = 0; i < bare.length; i += AT_ONCE) {
    await Promise.all(bare.slice(i, i + AT_ONCE).map(async (at) => {
      const a = await askForCode({ text: materialText(rows[at]) }, company);
      if (a.status !== 'ready') { found.set(at, problem(a)); return; }
      if (a.ignored.length) leftOut.push(line(at, a.ignored.join(', ')));
      rows[at].code = a.code;
      if (known.has(a.code)) return;
      Object.assign(rows[at], { description: a.title, status: a.approved ? 'approved' : 'draft', attributes: { source: CODE_SOURCE } });
      if (!rows[at].unit && a.unit && units.has(a.unit)) rows[at].unit = a.unit;
    }));
  }
  for (const i of bare) if (found.has(i)) errors.push(line(i, found.get(i)!));
  const first = new Map<string, number>();
  rows.forEach((r, i) => {
    if (!r.code) return;
    const before = first.get(r.code);
    if (before === undefined) first.set(r.code, i);
    else if (bare.includes(i) || bare.includes(before)) errors.push(line(i, tx('This is the same material as row {n} ({code}).', { n: before + 2, code: r.code })));
  });
  return { rows, errors, leftOut };
}
