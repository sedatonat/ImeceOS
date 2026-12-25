// The plan of tomorrow for a site (0168): what the site already knows about the day, and what does not fit together. Pure functions, no I/O here.
import { fmtDay } from './format';
import { KIND } from './lookahead';
import { PERMIT_TYPE } from './site-day';
import { tx, uiLang } from './tx';

export type PlanCrew = { crew: string; trade: string | null; firm: string | null; vendor_id: string | null; people: number; wps: string | null; seen: string };
export type PlanMachine = { id: string; code: string; name: string; class_code: string | null; plate: string | null; fault: string | null; fault_text: string | null; fault_id: string | null; check_due: string | null };
export type PlanPour = { id: string; number: string; at: string | null; crew: string | null; element: string | null; location: string | null; grade: string | null; qty: number };
export type PlanWork = { id: string; code: string; name: string; wps: string | null; waits: string[] | null };
export type DayFacts = {
  last: string | null; holiday: string | null; crews: PlanCrew[]; came: Record<string, number>; machines: PlanMachine[]; pours: PlanPour[]; away: number; works: PlanWork[];
  loads: { id: string; number: string; plate: string | null; arrived_on: string | null }[]; trips: { code: string; plate: string | null; status: string; load_type: string | null }[];
  checks: { id: string; number: string; title: string | null; at: string; location: string | null }[]; permits: { id: string; number: string; kind: string; location: string | null }[];
};
export type PlanRow = { crew: string; people: number; work: string; place: string; activity: string | null; from: string; to: string; permit: string; assets: string[] };
/** `text` stands in the list of the day, `short` beside the row it belongs to. */
export type Clash = { key: string; bad: boolean; text: string; short?: string; rows: number[]; href?: string };

const minutes = (t: string, none: number) => { const [h, m] = t.split(':').map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : none; };
/** Two rows meet when their times touch; a row without times takes the whole day. */
export const meets = (a: Pick<PlanRow, 'from' | 'to'>, b: Pick<PlanRow, 'from' | 'to'>) => minutes(a.from, 0) < minutes(b.to, 1440) && minutes(b.from, 0) < minutes(a.to, 1440);
export const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : '');
/** "08:00–12:00", or nothing for a row that takes the whole day. */
export const span = (r: Pick<PlanRow, 'from' | 'to'>) => (r.from && r.to ? `${hhmm(r.from)}–${hhmm(r.to)}` : r.from ? tx('from {t}', { t: hhmm(r.from) }) : r.to ? tx('until {t}', { t: hhmm(r.to) }) : '');

/** The rows a new plan starts with: the crews of the last day, with the work each one was on. A plan of the day before gives its rows on, with today's heads. */
export function startRows(f: Pick<DayFacts, 'crews' | 'works'>, before: PlanRow[] = []): PlanRow[] {
  const rows: PlanRow[] = [];
  for (const c of f.crews) {
    const old = before.filter((r) => r.crew === c.crew);
    if (old.length) { const sum = old.reduce((a, r) => a + r.people, 0); rows.push(...old.map((r, i) => ({ ...r, people: old.length === 1 ? c.people : i === 0 ? Math.max(0, c.people - (sum - r.people)) : r.people }))); continue; }
    const at = f.works.filter((w) => w.wps && w.wps === c.wps), w = at.find((x) => !x.waits?.length) ?? at[0];
    rows.push({ crew: c.crew, people: c.people, work: w?.name ?? '', place: '', activity: w?.id ?? null, from: '', to: '', permit: '', assets: [] });
  }
  return rows;
}

/** Everything in the plan that will not work out on the day, the worst first. */
export function clashes(rows: PlanRow[], f: DayFacts, day: string, project: string): Clash[] {
  const out: Clash[] = [], used = rows.map((r, i) => ({ r, i })).filter((x) => x.r.crew.trim() && x.r.people > 0), name = (m: PlanMachine) => `${m.name} (${m.code})`;
  for (const m of f.machines) {
    const at = rows.map((r, i) => ({ r, i })).filter((x) => x.r.assets.includes(m.id));
    if (!at.length) continue;
    const two = at.filter((a) => at.some((b) => b.i !== a.i && meets(a.r, b.r)));
    if (two.length > 1) out.push({ key: `two-${m.id}`, bad: true, rows: two.map((x) => x.i), text: tx('{m} is needed in {n} places at once: {c}', { m: name(m), n: two.length, c: two.map((x) => x.r.crew).join(', ') }) });
    if (m.fault) out.push({ key: `fault-${m.id}`, bad: true, rows: at.map((x) => x.i), text: tx('{m} has an open fault: {t}', { m: name(m), t: m.fault_text || m.fault }), href: '/app/equipment/work-orders' });
    if (m.check_due && m.check_due < day) out.push({ key: `check-${m.id}`, bad: true, rows: at.map((x) => x.i), text: tx('The inspection of {m} ran out on {d}', { m: name(m), d: fmtDay(m.check_due) }), href: '/app/equipment/inspections' });
  }
  const crews = new Map<string, { r: PlanRow; i: number }[]>();
  for (const x of used) crews.set(x.r.crew, [...(crews.get(x.r.crew) ?? []), x]);
  for (const [crew, at] of crews) {
    const known = f.crews.find((c) => c.crew === crew)?.people ?? 0, most = Math.max(...at.map((a) => at.filter((b) => meets(a.r, b.r)).reduce((s, b) => s + b.r.people, 0)));
    if (known && most > known * 1.2 && most - known >= 3) out.push({ key: `many-${crew}`, bad: false, rows: at.map((x) => x.i), text: tx('{c}: {n} people planned at once, {m} came the last time', { c: crew, n: most, m: known }), short: tx('{n} people planned at once, {m} came the last time', { n: most, m: known }) });
  }
  for (const { r, i } of used) {
    if (r.permit && !f.permits.some((p) => p.kind === r.permit)) out.push({ key: `permit-${i}`, bad: true, rows: [i], text: tx('{c}: no open permit for "{p}" on that day', { c: r.crew, p: PERMIT_TYPE[r.permit] ?? r.permit }), short: tx('No open permit for this on that day'), href: '/app/site/permits' });
    const w = r.activity ? f.works.find((x) => x.id === r.activity) : null;
    if (w?.waits?.length) { const k = w.waits.map((x) => (KIND[x as keyof typeof KIND] ?? x).toLocaleLowerCase(uiLang())).join(', '); out.push({ key: `waits-${i}`, bad: true, rows: [i], text: tx('{c}: "{w}" still waits for {k}', { c: r.crew, w: w.name, k }), short: tx('This work still waits for {k}', { k }), href: `/app/planning/lookahead?p=${project}` }); }
  }
  const idle = used.filter((x) => !x.r.work.trim());
  if (idle.length) out.push({ key: 'idle', bad: false, rows: idle.map((x) => x.i), text: tx('No work is written for: {c}', { c: idle.map((x) => `${x.r.crew} (${x.r.people})`).join(', ') }), short: tx('No work is written') });
  // a pour has its people when its own crew is in the plan, when a row names it, or when concrete people stand at the same place
  const same = (a: string, b: string | null) => !a.trim() || !b || a.trim().toLocaleLowerCase('tr') === b.trim().toLocaleLowerCase('tr'), pours = (r: PlanRow, p: PlanPour) => r.crew === p.crew || r.work.includes(p.number) || (f.crews.find((c) => c.crew === r.crew)?.trade === 'concrete' && same(r.place, p.location));
  for (const p of f.pours) if (!used.some((x) => pours(x.r, p))) out.push({ key: `pour-${p.id}`, bad: true, rows: [], text: tx('Concrete {n} at {t} has no crew in the plan', { n: p.number, t: hhmm(p.at) || '—' }), href: '/app/site/concrete' });
  const left = f.crews.filter((c) => c.people > 0 && !crews.has(c.crew));
  if (left.length) out.push({ key: 'left', bad: false, rows: [], text: tx('Not in the plan: {c}', { c: left.map((c) => `${c.crew} (${c.people})`).join(', ') }) });
  if (f.holiday) out.push({ key: 'holiday', bad: false, rows: [], text: tx('The day is a holiday: {h}', { h: f.holiday }) });
  return out.sort((a, b) => Number(b.bad) - Number(a.bad));
}

export type Told = { crew: string; firm: string | null; plan: number; came: number | null; work: string };
/** The plan against who came: one line per crew, a crew nobody had planned too. */
export function told(rows: PlanRow[], f: Pick<DayFacts, 'came' | 'crews'>): Told[] {
  const names = [...new Set([...rows.map((r) => r.crew), ...Object.keys(f.came)])], any = Object.keys(f.came).length > 0;
  return names.map((crew) => ({ crew, firm: f.crews.find((c) => c.crew === crew)?.firm ?? null, plan: rows.filter((r) => r.crew === crew).reduce((a, r) => a + r.people, 0), came: any ? f.came[crew] ?? 0 : null, work: [...new Set(rows.filter((r) => r.crew === crew && r.work).map((r) => r.work))].join(' · ') }));
}

/** The plan as a text to paste into a message, for all crews or for one. */
export function planText(rows: PlanRow[], f: Pick<DayFacts, 'machines'>, head: string, note?: string | null, crew?: string): string {
  const machine = (id: string) => { const m = f.machines.find((x) => x.id === id); return m ? `${m.name} (${m.code})` : ''; };
  const one = (r: PlanRow) => [`${r.crew} · ${tx('{n} people', { n: r.people })}${span(r) ? ` · ${span(r)}` : ''}`, r.work && `${tx('Work')}: ${r.work}`, r.place && `${tx('Place')}: ${r.place}`, r.assets.length && `${tx('Machine')}: ${r.assets.map(machine).filter(Boolean).join(', ')}`, r.permit && `${tx('Permit')}: ${PERMIT_TYPE[r.permit] ?? r.permit}`].filter(Boolean).join('\n');
  return [head, ...rows.filter((r) => r.crew && r.people > 0 && (!crew || r.crew === crew)).map(one), note?.trim()].filter(Boolean).join('\n\n');
}
