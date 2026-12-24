// Tables copied from Excel into a text box (server + client, no I/O here).

/** A word in small letters, by Turkish and by English rules, so that "TİP", "tip" and "TITLE" are all found. */
export const low = (s: string) => [s.trim().toLocaleLowerCase('tr'), s.trim().toLowerCase()];
/** 24.12.2026, 24/12/26 or 2026-12-24 → 2026-12-24; anything else is no date. */
export function readDay(v: string): string | null {
  const s = v.trim(), iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s), tr = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})$/.exec(s), p = iso ? [iso[1], iso[2], iso[3]] : tr ? [tr[3].length === 2 ? `20${tr[3]}` : tr[3], tr[2], tr[1]] : null;
  if (!p) return null;
  const out = `${p[0]}-${p[1].padStart(2, '0')}-${p[2].padStart(2, '0')}`, d = new Date(`${out}T00:00:00Z`);
  return Number.isNaN(+d) || d.toISOString().slice(0, 10) !== out ? null : out;
}
/** The cells of a pasted table and what each column means. A first row with at least two known titles is a title row and is not among the lines. */
export function readTable<K extends string>(text: string, titles: [K, RegExp][]): { head: (K | undefined)[]; titled: boolean; lines: string[][] } {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim()).map((l) => (l.includes('\t') ? l.split('\t') : l.split(';')).map((c) => c.trim().replace(/^"|"$/g, '')));
  const head = (lines[0] ?? []).map((c) => titles.find(([, re]) => low(c).some((x) => re.test(x)))?.[0]), titled = head.filter(Boolean).length >= 2;
  return { head, titled, lines: titled ? lines.slice(1) : lines };
}
