// The same material wanted by several sites at the same time (0167). Plain functions, no database.
import { fmtNum } from './format';
import { tx } from './tx';

export type Want = { line_id: string; mr_id: string; mr: string; project_id: string; code: string; item: string; unit: string | null; qty: number; need_on: string | null; guess: number | null; currency: string | null; category: string | null; rfq_id: string | null; rfq: string | null; rfq_line_id: string | null; rfq_due: string | null };
export type Offer = { line: string; vendor_id: string; vendor: string; price: number; currency: string };
export type Site = { job_no: string; name: string; country: string | null };
export type WLine = Want & { country: string | null; job: string; best: Offer | null; offers: number };
export type Gap = { offer: WLine; rows: { line: WLine; less: number }[]; amount: number; currency: string };
export type Together = { code: string; item: string; unit: string | null; lines: WLine[]; sites: string[]; free: WLine[]; asked: WLine[]; from: string | null; to: string | null; worth: number; kind: 'free' | 'asked'; gaps: Gap[] };
export type Apart = { code: string; item: string; unit: string | null; currency: string; country: string | null; orders: number; projects: number; qty: number; spent: number; low: number; high: number; lost: number; low_po: string; low_no: string; low_project: string; low_on: string };
export type Skip = { stock_code: string; why: string; until: string; created_by: string | null };

/** The lowest price of one line among the last word of every supplier, compared in one currency. */
export function bestOffer(list: (Offer & { round: number })[], rate: (c: string) => number): { best: Offer | null; n: number } {
  const last = new Map<string, Offer & { round: number }>();
  for (const o of list) { const was = last.get(o.vendor_id); if (o.price > 0 && (!was || o.round > was.round)) last.set(o.vendor_id, o); }
  const all = [...last.values()].sort((a, b) => a.price * rate(a.currency) - b.price * rate(b.currency) || a.vendor.localeCompare(b.vendor, 'tr'));
  return { best: all[0] ?? null, n: all.length };
}
/** What the cheapest offer of one site would save the others of its country. Across a border the prices are not comparable: customs and transport differ. */
export function gapsOf(lines: WLine[]): Gap[] {
  const out: Gap[] = [], land = [...new Set(lines.map((l) => l.country))];
  for (const c of land) for (const cur of [...new Set(lines.filter((l) => l.country === c && l.best).map((l) => l.best!.currency))]) {
    const own = lines.filter((l) => l.country === c && l.best?.currency === cur), low = [...own].sort((a, b) => a.best!.price - b.best!.price)[0];
    const rows = own.filter((l) => l.project_id !== low.project_id && l.best!.price > low.best!.price).map((line) => ({ line, less: Math.round((line.best!.price - low.best!.price) * line.qty * 100) / 100 }));
    if (rows.length) out.push({ offer: low, rows, amount: rows.reduce((a, r) => a + r.less, 0), currency: cur });
  }
  return out;
}
/** Materials that at least two sites want and nobody has ordered yet; the largest first. */
export function together(list: WLine[], rate: (c: string) => number): Together[] {
  const by = new Map<string, WLine[]>();
  for (const l of list) by.set(l.code, [...(by.get(l.code) ?? []), l]);
  return [...by.values()].filter((v) => new Set(v.map((l) => l.project_id)).size > 1 && new Set(v.map((l) => l.unit)).size === 1).map((v) => {
    const lines = [...v].sort((a, b) => a.job.localeCompare(b.job) || (a.need_on ?? '9').localeCompare(b.need_on ?? '9') || a.line_id.localeCompare(b.line_id)), free = lines.filter((l) => !l.rfq_id), days = lines.map((l) => l.need_on).filter((d): d is string => !!d).sort();
    return { code: lines[0].code, item: lines[0].item, unit: lines[0].unit, lines, sites: [...new Set(lines.map((l) => l.job))], free, asked: lines.filter((l) => l.rfq_id), from: days[0] ?? null, to: days.at(-1) ?? null,
      worth: lines.reduce((a, l) => a + l.qty * (l.best ? l.best.price * rate(l.best.currency) : (l.guess ?? 0) * rate(l.currency ?? 'TRY')), 0), kind: new Set(free.map((l) => l.project_id)).size > 1 ? 'free' as const : 'asked' as const, gaps: gapsOf(lines) };
  }).sort((a, b) => b.worth - a.worth || a.code.localeCompare(b.code));
}
/** The lines that are ticked when the form opens: the country with the most money in it. */
export function firstPick(free: WLine[]): Set<string> {
  const by = new Map<string | null, number>();
  for (const l of free) by.set(l.country, (by.get(l.country) ?? 0) + 1);
  const most = [...by].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))[0]?.[0];
  return new Set((new Set(free.filter((l) => l.country === most).map((l) => l.project_id)).size > 1 ? free.filter((l) => l.country === most) : free).map((l) => l.line_id));
}
const q = (n: number) => fmtNum(n, n % 1 ? 2 : 0);
/** What to write to the suppliers who are already asked: one price for the whole quantity. In the supplier's language. */
export function volumeLetter(t: Together, names: (id: string) => string, firm: string, lang: 'tr' | 'en', day: (d: string | null) => string): string {
  const rows = t.lines.map((l) => `- ${l.job} ${names(l.project_id)}: ${q(l.qty)} ${l.unit ?? ''}${l.need_on ? `, ${day(l.need_on)}` : ''}${l.rfq ? ` (${l.rfq})` : ''}`), sum = `${q(t.lines.reduce((a, l) => a + l.qty, 0))} ${t.unit ?? ''}`.trim();
  return (lang === 'tr'
    ? ['Merhaba,', '', `${t.item} için birden çok şantiyemizin ihtiyacı var:`, ...rows, '', `Toplam ${sum}. Sizden bütün miktar için tek bir birim fiyat istiyoruz. Teslimat yine her şantiyeye ayrı ayrı ve yazılı günlerde olacak, her şantiye kendi siparişini verecek.`, '', 'Saygılarımızla,', firm]
    : ['Hello,', '', `Several of our sites need ${t.item}:`, ...rows, '', `${sum} in total. Please give us one unit price for the whole quantity. Delivery stays separate for every site on the days above, and every site places its own order.`, '', 'Kind regards,', firm]).join('\n');
}
/** "3 sites, 2 countries". */
export const spreadText = (t: Together) => { const c = new Set(t.lines.map((l) => l.country)).size; return c > 1 ? tx('{n} sites in {c} countries', { n: t.sites.length, c }) : tx('{n} sites', { n: t.sites.length }); };
