import { addDays, dayDiff } from './claims';
import { fileLang, parseMoney, parseSmall } from './number';
import { low, readDay, readTable } from './paste';
import { L, tx } from './tx';

// Land and neighbours (0164): pure calculations, no I/O.

export type State = 'new' | 'talks' | 'agreed' | 'court' | 'free' | 'back';
export const STATES: State[] = ['new', 'talks', 'agreed', 'court', 'free', 'back'];
export const STATE_NAME: Record<State, string> = L({ new: 'Nobody has asked yet', talks: 'In talks', agreed: 'Agreed, not handed over', court: 'In court', free: 'Free to enter', back: 'Handed back to its owner' });
export const STATE_TONE: Record<State, 'ok' | 'warn' | 'danger' | 'muted' | undefined> = { new: 'muted', talks: 'warn', agreed: undefined, court: 'danger', free: 'ok', back: 'muted' };
export type Side = 'both' | 'left' | 'right';
export const SIDES: Side[] = ['both', 'left', 'right'];
export const SIDE_NAME: Record<Side, string> = L({ both: 'Whole width', left: 'Left side', right: 'Right side' });
export type Use = 'field' | 'orchard' | 'building' | 'yard' | 'public' | 'forest' | 'other';
export const USES: Use[] = ['field', 'orchard', 'building', 'yard', 'public', 'forest', 'other'];
export const USE_NAME: Record<Use, string> = L({ field: 'Farm field', orchard: 'Orchard or vineyard', building: 'Building', yard: 'Yard or plot', public: 'Public land', forest: 'Forest', other: 'Other' });
export type How = 'buy' | 'expropriate' | 'rent' | 'permit';
export const HOWS: How[] = ['buy', 'expropriate', 'rent', 'permit'];
export const HOW_NAME: Record<How, string> = L({ buy: 'Purchase', expropriate: 'Expropriation', rent: 'Renting', permit: 'Permit of an authority' });
export type Parcel = { id: string; project_id: string; name: string; place: string | null; km_from: number | null; km_to: number | null; side: Side; area_m2: number | null; used_as: Use; how: How; state: State; expected_on: string | null; free_on: string | null; until_on: string | null; note: string | null };
export type Owner = { id: string; parcel_id: string; name: string; phone: string | null; share: string | null; signed_on: string | null; note: string | null };
export type Talk = { id: string; parcel_id: string; on_day: string; kind: TalkKind; mood: Mood; note: string; state: State | null; next_on: string | null; by_user: string | null };
export type TalkKind = 'visit' | 'call' | 'letter' | 'office';
export const TALK_NAME: Record<TalkKind, string> = L({ visit: 'Visit', call: 'Phone call', letter: 'Letter', office: 'Land office or court' });
export type Mood = 'good' | 'hard' | 'none';
export const MOOD_NAME: Record<Mood, string> = L({ good: 'Went well', hard: 'Was difficult', none: 'Nobody was met' });
export type Front = { id: string; project_id: string; name: string; km_from: number; km_to: number; per_day: number; begins_on: string; at_km: number | null; at_on: string | null; closed_on: string | null; note: string | null };

/** 24.35 → 24+350, as the pegs along the route say it. */
export const kmText = (km: number) => { const m = Math.round(km * 1000); return `${Math.floor(m / 1000)}+${String(m % 1000).padStart(3, '0')}`; };
/** "24+350", "24,350" or "24.35"; null when it is none of these. */
export function readKm(v: string | null | undefined): number | null {
  const s = (v ?? '').replace(/\s|km/gi, ''), p = /^(\d+)\+(\d{1,3})(?:[.,](\d+))?$/.exec(s);
  if (p) return Number(p[1]) + Number(`${p[2]}.${p[3] ?? 0}`) / 1000;
  const n = s ? parseSmall(s) : null;
  return n !== null && Number.isFinite(n) && n >= 0 ? n : null;
}

/** A crew outside works on Saturday too; Sunday and a full public holiday are free. */
const works = (d: string, off: Set<string>) => new Date(`${d}T12:00:00Z`).getUTCDay() !== 0 && !off.has(d);
/** The n-th working day from a day on; n = 1 is that day itself, or the first working day after it. */
export function workday(from: string, n: number, off: Set<string>): string {
  let d = from, left = n;
  for (let i = 0; i < 6000; i++, d = addDays(d, 1)) if (works(d, off) && --left <= 0) return d;
  return d;
}
/** Working days from one day up to the day before another. */
export function workingDays(from: string, to: string, off: Set<string>): number {
  let n = 0;
  for (let d = from, i = 0; d < to && i < 6000; d = addDays(d, 1), i++) if (works(d, off)) n++;
  return n;
}

export type Need = { parcel: Parcel; km: number; on: string; days: number; stop: boolean };
export type Way = {
  /** Where the crew stands today by its pace, never beyond a closed parcel; `told` is the day of the last report, null when nobody has reported. */
  here: number; told: string | null; dir: 1 | -1;
  /** The parcels ahead that are not free, in the order in which the crew reaches them. */
  needs: Need[];
  /** The first of them that will not be free in time: this is where the crew stands still. */
  stop: Need | null;
  /** Kilometres and working days up to that point, or up to the end of the stretch. */
  free: number; freeDays: number; ends: string; started: boolean; stands: boolean;
  /** The first part of that way for which no parcel is entered: nobody knows whether the crew may go in there. */
  gap: { from: number; to: number } | null;
};
/** Goes from parcel to parcel; a hole of less than half a metre is a rounding of the pegs. */
function gapOf(a: number, b: number, parcels: Parcel[]): Way['gap'] {
  const dir = b > a ? 1 : -1, on = parcels.filter((p) => p.km_from !== null && p.km_to !== null).map((p) => (dir > 0 ? [p.km_from!, p.km_to!] : [p.km_to!, p.km_from!])).sort((x, y) => dir * (x[0] - y[0])), after = (km: number, x: number) => dir * (km - x) > 0.0005;
  let edge = a;
  for (const [near, far] of on) { if (after(near, edge)) break; if (after(far, edge)) edge = far; }
  if (!after(b, edge)) return null;
  const next = on.find(([near]) => after(near, edge));
  return { from: edge, to: next && after(b, next[0]) ? next[0] : b };
}
/** How far a crew gets before a parcel stops it. Every day is counted from the last reported place at the entered pace. */
export function wayOf(f: Front, parcels: Parcel[], off: Set<string>, today: string): Way {
  const dir = f.km_to > f.km_from ? 1 : -1, at = f.at_km ?? f.km_from, first = f.at_on ? addDays(f.at_on, 1) : f.begins_on, step = f.per_day / 1000;
  const reach = (km: number) => workday(first, Math.floor(Math.abs(km - at) / step + 1e-9) + 1, off), needs: Need[] = [];
  for (const p of parcels) {
    if (p.project_id !== f.project_id || p.km_from === null || p.km_to === null || p.state === 'free') continue;
    const near = dir > 0 ? p.km_from : p.km_to, far = dir > 0 ? p.km_to : p.km_from;
    if (dir * (far - at) <= 1e-9 || dir * (f.km_to - near) <= 1e-9) continue; // behind the crew, or beyond its stretch
    const km = dir * (near - at) > 0 ? near : at, on = reach(km), day = p.expected_on && p.expected_on >= today ? p.expected_on : null, stop = !day || day > on; // a day that has passed without the land is no day
    needs.push({ parcel: p, km, on, days: stop && day ? workingDays(on > today ? on : today, day, off) : 0, stop });
  }
  needs.sort((a, b) => dir * (a.km - b.km) || a.on.localeCompare(b.on) || a.parcel.name.localeCompare(b.parcel.name, 'tr', { numeric: true }));
  const stop = needs.find((n) => n.stop) ?? null, went = today > first ? workingDays(first, today, off) * step : 0, limit = stop ? stop.km : f.km_to;
  const here = Math.abs(limit - at) < went ? limit : at + dir * went, started = !!f.at_on || f.begins_on <= today, base = today > first ? today : first, whole = (km: number) => Math.ceil(km / step - 1e-9);
  return { here, told: f.at_on, dir, needs, stop, free: Math.abs(limit - here), freeDays: stop ? (stop.on > base ? workingDays(base, stop.on, off) : 0) : whole(Math.abs(f.km_to - here)), ends: workday(first, Math.max(1, whole(Math.abs(f.km_to - at))), off), started, stands: !!stop && started && stop.on <= today, gap: gapOf(here, limit, parcels.filter((p) => p.project_id === f.project_id)) };
}
/** The parcels a crew enters within the next days, closed or not: what was promised there has to be known before the machines come. */
export function aheadOf(f: Front, w: Way, parcels: Parcel[], off: Set<string>, today: string, days = 14): Parcel[] {
  const from = w.here, to = from + w.dir * Math.min(Math.abs(f.km_to - from), (f.per_day / 1000) * workingDays(f.begins_on > today && !f.at_on ? f.begins_on : today, addDays(today, days), off)), lo = Math.min(from, to), hi = Math.max(from, to);
  return hi - lo < 1e-9 ? [] : parcels.filter((p) => p.project_id === f.project_id && p.km_from !== null && p.km_to !== null && p.km_from < hi && p.km_to > lo).sort((a, b) => w.dir * (a.km_from! - b.km_from!));
}
/** The day on which each parcel is needed: the first crew that gets there decides. */
export function needOf(ways: { f: Front; w: Way }[]): Map<string, Need & { front: Front }> {
  const out = new Map<string, Need & { front: Front }>();
  for (const { f, w } of ways) for (const n of w.needs) { const o = out.get(n.parcel.id); if (!o || n.on < o.on) out.set(n.parcel.id, { ...n, front: f }); }
  return out;
}
/** Length of the route that parcels cover, and how much of it may be entered over its whole width. */
export function lengthOf(parcels: Parcel[]): { all: number; free: number; from: number; to: number } {
  const on = parcels.filter((p) => p.km_from !== null && p.km_to !== null), cuts = [...new Set(on.flatMap((p) => [p.km_from!, p.km_to!]))].sort((a, b) => a - b);
  let all = 0, free = 0;
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1], b = cuts[i], here = on.filter((p) => p.km_from! < b - 1e-9 && p.km_to! > a + 1e-9);
    if (!here.length) continue;
    all += b - a; if (here.every((p) => p.state === 'free')) free += b - a;
  }
  return { all, free, from: cuts[0] ?? 0, to: cuts[cuts.length - 1] ?? 0 };
}
/** What the land office works on next: what stops a crew first, then the day it is needed, then everything else that is not free. */
export const byNeed = (need: Map<string, Need>) => (a: Parcel, b: Parcel) => {
  const x = need.get(a.id), y = need.get(b.id), rank = (p: Parcel, n?: Need) => (p.state === 'free' || p.state === 'back' ? 3 : n?.stop ? 0 : n ? 1 : 2);
  return rank(a, x) - rank(b, y) || (x?.on ?? '9').localeCompare(y?.on ?? '9') || (a.km_from ?? 1e6) - (b.km_from ?? 1e6) || a.name.localeCompare(b.name, 'tr', { numeric: true });
};
/** Rented land that has to go back soon, or should have gone back. */
export const endsSoon = (p: Parcel, today: string, days = 60) => p.state === 'free' && !!p.until_on && p.until_on <= addDays(today, days);

// ── Promises ──
export type PromiseKind = 'pay' | 'restore' | 'access' | 'water' | 'fence' | 'notice' | 'other';
export const PROMISES: PromiseKind[] = ['pay', 'restore', 'access', 'water', 'fence', 'notice', 'other'];
export const PROMISE_NAME: Record<PromiseKind, string> = L({ pay: 'Payment', restore: 'Put the land back in order', access: 'Keep the way open', water: 'Water and irrigation', fence: 'Fence or gate', notice: 'Call before entering', other: 'Other' });
export type Vow = { id: string; project_id: string; parcel_id: string | null; complaint_id: string | null; kind: PromiseKind; what: string; amount: number | null; currency: string | null; due_on: string | null; who: string | null; done_on: string | null; done_note: string | null };
export type VowState = 'done' | 'late' | 'soon' | 'later' | 'always';
export const vowState = (v: Pick<Vow, 'done_on' | 'due_on'>, today: string): VowState => (v.done_on ? 'done' : !v.due_on ? 'always' : v.due_on < today ? 'late' : v.due_on <= addDays(today, 14) ? 'soon' : 'later');

// ── Complaints ──
export type Trouble = 'noise' | 'dust' | 'crack' | 'water' | 'road' | 'access' | 'crop' | 'other';
export const TROUBLES: Trouble[] = ['noise', 'dust', 'crack', 'water', 'road', 'access', 'crop', 'other'];
export const TROUBLE_NAME: Record<Trouble, string> = L({ noise: 'Noise', dust: 'Dust and mud', crack: 'Crack or damage', water: 'Water', road: 'State of the road', access: 'Way to a house or field', crop: 'Damage to the crop', other: 'Other' });
export type CState = 'open' | 'answered' | 'closed';
export type Complaint = { id: string; project_id: string; number: string; on_day: string; person: string | null; phone: string | null; parcel_id: string | null; km: number | null; place: string | null; kind: Trouble; what: string; answer_by: string; state: CState; answered_on: string | null; closed_on: string | null; owner_id: string | null; created_by: string | null };
export type CStep = { id: string; complaint_id: string; kind: 'answered' | 'closed' | 'again' | 'note'; on_day: string; note: string; by_user: string | null };
export const CSTEP_NAME: Record<CStep['kind'], string> = L({ answered: 'Answered', closed: 'Closed', again: 'The trouble came back', note: 'Note' });
export const waitsLong = (c: Complaint, today: string) => c.state === 'open' && c.answer_by < today;
/** How many of the answers of a period came in time; an open complaint whose day has passed counts as late. */
export function answerRate(rows: Complaint[], from: string, today: string): { n: number; good: number; days: number | null } {
  const xs = rows.filter((c) => c.on_day >= from && (c.answered_on || c.answer_by < today)), done = xs.filter((c) => c.answered_on);
  return { n: xs.length, good: done.filter((c) => c.answered_on! <= c.answer_by).length, days: done.length ? Math.round((done.reduce((a, c) => a + dayDiff(c.on_day, c.answered_on!), 0) / done.length) * 10) / 10 : null };
}
/** What the neighbours complain about most. */
export const byTrouble = (rows: Complaint[], from: string) => TROUBLES.map((k) => ({ k, n: rows.filter((c) => c.kind === k && c.on_day >= from).length, open: rows.filter((c) => c.kind === k && c.state !== 'closed').length })).filter((x) => x.n || x.open).sort((a, b) => b.n - a.n || b.open - a.open);

// ── A parcel list pasted from Excel ──
export type ParcelRow = { name: string; place?: string; km_from?: number; km_to?: number; side?: Side; area?: number; used_as?: Use; how?: How; owner?: string; phone?: string; share?: string; expected?: string; note?: string };
type Col = keyof ParcelRow | 'block';
const TITLES: [Col, RegExp][] = [
  ['block', /^(block|ada|ada no)\.?$/], ['name', /^(parcel|plot|parcel (no|number)|parsel|parsel no|ada ?[/-] ?parsel( no)?|ada parsel)\.?$/], ['place', /^(place|village|district|town|köy|köyü|mahalle|mahallesi|köy ?\/ ?mahalle|mevki|yer)$/],
  ['km_from', /^(km from|from km|from|start( km)?|km start|(km )?başlangıç( km)?|baş(langıç)? km|km baş)$/], ['km_to', /^(km to|to km|to|end( km)?|km end|(km )?bitiş( km)?|bit(iş)? km|km bit)$/], ['side', /^(side|taraf|yön)$/], ['area', /^(area|surface|alan|yüzölçümü|yüzölçüm)\s*(\(?\s*(m2|m²)\s*\)?)?$|^(m2|m²)$/],
  ['used_as', /^(use|used as|land use|cinsi|cins|nitelik|niteliği|kullanım)$/], ['how', /^(how|way|method|edinim( şekli)?|yöntem|nasıl)$/], ['owner', /^(owner|owner name|malik|maliki|mal sahibi|sahibi)$/], ['phone', /^(phone|telephone|mobile|tel|telefon|gsm)\.?$/], ['share', /^(share|hisse|pay)$/],
  ['expected', /^(expected|free on|free by|beklenen( tarih)?|teslim( tarihi)?)$/], ['note', /^(notes?|remarks?|not|notlar|açıklama)$/],
];
const word = <K extends string>(c: string, map: [K, RegExp][]) => map.find(([, re]) => low(c).some((x) => re.test(x)))?.[0];
const SIDE_WORDS: [Side, RegExp][] = [['left', /^(left|sol|l)/], ['right', /^(right|sağ|r)/], ['both', /^(both|whole|iki|her|tam|tüm|orta)/]];
const USE_WORDS: [Use, RegExp][] = [['orchard', /(orchard|vineyard|bahçe|bağ|meyve|zeytin)/], ['building', /(building|house|bina|ev|konut|ahır|depo)/], ['forest', /(forest|orman)/], ['public', /(public|treasury|hazine|mera|kamu|yol|dere)/], ['yard', /(yard|şantiye|stok|ocak)/], ['field', /(field|tarla|arazi|arsa)/]];
const HOW_WORDS: [How, RegExp][] = [['expropriate', /(expropriat|kamulaştırma)/], ['rent', /(rent|lease|kira)/], ['permit', /(permit|permission|izin|tahsis|irtifak)/], ['buy', /(buy|purchase|satın|satış)/]];
/** Rows of a parcel list copied from Excel; the title row decides the columns. Block and parcel in two columns become "112/7"; the same parcel on several rows is one parcel with several owners. */
export function parseParcels(text: string): { rows: ParcelRow[]; skipped: number; error?: string } {
  const { head, titled, lines } = readTable(text, TITLES), lang = fileLang(text), rows: ParcelRow[] = [];
  if (!lines.length) return { rows, skipped: 0, error: tx('Paste the rows of the list first.') };
  if (titled && !head.includes('name')) return { rows, skipped: 0, error: tx('The list needs a column with the parcel.') };
  const cols: (Col | undefined)[] = titled ? head : ['name', 'place', 'km_from', 'km_to', 'area', 'owner', 'phone', 'expected'];
  let skipped = 0;
  for (const [i, cells] of lines.entries()) {
    const r: ParcelRow = { name: '' }, n = i + (titled ? 2 : 1), bad = (v: string, what: string) => ({ rows: [], skipped: 0, error: tx('Row {n}: "{v}" is not {what}.', { n, v, what }) });
    let block = '';
    for (const [j, c] of cells.entries()) {
      const k = cols[j];
      if (!k || !c) continue;
      if (k === 'block') block = c;
      else if (k === 'km_from' || k === 'km_to') { const v = readKm(c); if (v === null) return bad(c, tx('a kilometre (24+350)')); r[k] = v; }
      else if (k === 'area') { const v = parseMoney(c.replace(/\s|m2|m²/gi, ''), lang); if (v === null || !(v > 0)) return bad(c, tx('an area in square metres')); r.area = v; }
      else if (k === 'expected') { const v = readDay(c); if (!v) return bad(c, tx('a day (24.12.2026)')); r.expected = v; }
      else if (k === 'side') { const v = word(c, SIDE_WORDS); if (!v) return bad(c, tx('a side (left, right, whole)')); r.side = v; }
      else if (k === 'used_as') r.used_as = word(c, USE_WORDS) ?? 'other';
      else if (k === 'how') { const v = word(c, HOW_WORDS); if (!v) return bad(c, tx('a way to get the land (purchase, expropriation, rent, permit)')); r.how = v; }
      else r[k] = c;
    }
    if (block && r.name) r.name = `${block}/${r.name}`;
    if (r.name && !low(r.name).some((x) => /^(toplam|total|genel toplam)\b/.test(x))) rows.push(r); else skipped++;
  }
  return rows.length ? { rows, skipped } : { rows, skipped, error: tx('No row with a parcel was found.') };
}
