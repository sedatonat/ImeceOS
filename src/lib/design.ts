// Design: how far each drawing is against its plan, and what waits for it (server + client, no I/O here). How far a revision has come is decided in the database (0142).
import { addDays, dayDiff } from './claims';
import { L, tx } from './tx';
import type { Tone } from '@/components/ui';

export type Place = 'start' | 'review' | 'revise' | 'next' | 'done';
export type Last = 'approval' | 'site';
export type Doc = {
  id: string; project_id: string; number: string; title: string; discipline: string | null; doc_type: string | null; area: string | null; wps_code: string | null; current_rev_id: string | null;
  first_on: string | null; approval_on: string | null; site_on: string | null; last_stage: Last; weight: number; owner_id: string | null; note: string | null; planned: boolean;
  stage: number; first_done: string | null; approval_done: string | null; site_done: string | null; site_rev: string | null; issues: number;
  cur_rev: string | null; cur_stage: number; cur_on: string | null; work_on: string | null; works: number; place: Place; place_since: string | null; next_on: string | null;
};
export type Need = { activity_id: string; document_id: string };
export type Work = { id: string; project_id: string; code: string; name: string; start: string; finish: string | null; progress: number; wps: string | null; docs: Doc[]; ready: number; known: boolean };

export const PLACE_NAME: Record<Place, string> = L({ start: 'Not issued yet', review: 'With the reviewer', revise: 'Came back, to be revised', next: 'Approved, not released for the site', done: 'Finished' });
export const PLACE_TONE: Record<Place, Tone> = { start: 'muted', review: 'gold', revise: 'danger', next: 'warn', done: 'ok' };
export const LAST_NAME: Record<Last, string> = L({ site: 'Release for the site', approval: 'Approval' });
/** The step a document waits for, by how far it has come. */
export const STEP_NAME: string[] = L(['First issue', 'Approval', 'Release for the site']);
export const stepsOf = (d: Pick<Doc, 'last_stage'>) => (d.last_stage === 'approval' ? 2 : 3);

/** What each stage is worth: issuing it the first time is most of the work. A calculation ends with its approval. */
const WORTH: Record<Last, number[]> = { approval: [0, 70, 100, 100], site: [0, 60, 85, 100] };
const reached = (first: string | null, approval: string | null, site: string | null, day: string) => (site && site <= day ? 3 : approval && approval <= day ? 2 : first && first <= day ? 1 : 0);
/** Share of the work that was planned, or is done, by the end of a day; documents without dates are left out. */
export function progress(docs: Doc[], day: string, what: 'plan' | 'done'): number {
  let all = 0, sum = 0;
  for (const d of docs) if (d.planned) {
    const w = Number(d.weight);
    all += w;
    sum += w * WORTH[d.last_stage][what === 'plan' ? reached(d.first_on, d.approval_on, d.site_on, day) : reached(d.first_done, d.approval_done, d.site_done, day)];
  }
  return all ? sum / all : 0;
}
/** Planned and real share month by month; the real line stops today. At most about 40 points. */
export function curve(docs: Doc[], today: string): { day: string; plan: number; done: number | null }[] {
  const days = docs.filter((d) => d.planned).flatMap((d) => [d.first_on, d.approval_on, d.site_on, d.first_done]).filter((x): x is string => !!x).sort();
  if (!days.length) return [];
  const ends: string[] = [], last = days[days.length - 1] > today ? days[days.length - 1] : today;
  for (let m = `${days[0].slice(0, 7)}-01`; m <= last; ) { const next = addDays(m, 32).slice(0, 7); ends.push(addDays(`${next}-01`, -1)); m = `${next}-01`; }
  const step = Math.ceil(ends.length / 40), out = ends.filter((_, i) => (ends.length - 1 - i) % step === 0).map((day) => ({ day, plan: progress(docs, day, 'plan'), done: day <= today ? progress(docs, day, 'done') : null }));
  const now = { day: today, plan: progress(docs, today, 'plan'), done: progress(docs, today, 'done') };
  return [...out.filter((p) => p.day < today), now, ...out.filter((p) => p.day > today)];
}
/** The day the last drawing leaves at the speed of the last 90 days; null when nothing moved or everything is finished. */
export function forecast(docs: Doc[], today: string): string | null {
  const now = progress(docs, today, 'done'), speed = (now - progress(docs, addDays(today, -90), 'done')) / 90;
  return now >= 99.95 || speed <= 0.005 ? null : addDays(today, Math.ceil((100 - now) / speed));
}

export const isLate = (d: Pick<Doc, 'place' | 'next_on'>, today: string) => d.place !== 'done' && !!d.next_on && d.next_on < today;
export const isSoon = (d: Pick<Doc, 'place' | 'next_on'>, today: string) => d.place !== 'done' && !!d.next_on && d.next_on >= today && d.next_on <= addDays(today, 28);
export const noDate = (d: Pick<Doc, 'place' | 'next_on'>) => d.place !== 'done' && !d.next_on;
/** Good enough for the work: released for the site, or approved when the document ends there. */
export const isReady = (d: Pick<Doc, 'stage' | 'last_stage'>) => d.stage >= stepsOf(d);
/** A real pile-up is a review that has been lying longer than a month. */
export const REVIEW_LONG = 30;
export const waitingDays = (d: Pick<Doc, 'place_since'>, today: string) => (d.place_since ? Math.max(0, dayDiff(d.place_since, today)) : 0);

// ── Interfaces ──
export type IStatus = 'open' | 'given' | 'accepted' | 'dropped';
export type Iface = {
  id: string; project_id: string; number: string; title: string; detail: string | null; giver: string; taker: string; giver_org_id: string | null; taker_org_id: string | null; giver_id: string | null; taker_id: string | null;
  needed_on: string; document_id: string | null; status: IStatus; given_on: string | null; accepted_on: string | null; created_by: string | null;
};
export const ISTATUS_NAME: Record<IStatus, string> = L({ open: 'Waited for', given: 'Given, to be checked', accepted: 'Accepted', dropped: 'No longer needed' });
export const ISTATUS_TONE: Record<IStatus, Tone> = { open: 'warn', given: 'gold', accepted: 'ok', dropped: 'muted' };
export const EVENT_NAME: Record<string, string> = L({ opened: 'Asked for', date: 'New day', given: 'Given', returned: 'Sent back, something is missing', accepted: 'Accepted', dropped: 'No longer needed' });
export const ifaceLate = (i: Pick<Iface, 'status' | 'needed_on'>, today: string) => i.status === 'open' && i.needed_on < today;

// ── Questions ──
export type Question = {
  id: string; project_id: string; number: string; mail_type: string; subject: string; sent_on: string; due_date: string | null; closed_on: string | null; from_code: string | null; from_name: string | null; from_us: boolean;
  to_codes: string; to_names: string; to_us: boolean; answered_on: string | null; answer_id: string | null; activity_id: string | null; stops_work: boolean; price_effect: boolean; note: string | null;
  activity_name: string | null; activity_on: string | null;
};
export const isWaiting = (q: Pick<Question, 'answered_on' | 'closed_on'>) => !q.answered_on && !q.closed_on;
/** Average days to an answer, per company that was asked, over the letters answered since a day. */
export function answerTimes(all: Question[], since: string, today: string) {
  const by = new Map<string, { name: string; days: number; n: number; open: number; late: number; oldest: number }>();
  for (const q of all) {
    const k = q.to_names, r = by.get(k) ?? { name: k, days: 0, n: 0, open: 0, late: 0, oldest: 0 };
    if (isWaiting(q)) { r.open++; if (q.due_date && q.due_date < today) r.late++; r.oldest = Math.max(r.oldest, dayDiff(q.sent_on, today)); }
    else if (q.answered_on && q.answered_on >= since) { r.n++; r.days += Math.max(0, dayDiff(q.sent_on, q.answered_on)); }
    by.set(k, r);
  }
  return [...by.values()].filter((r) => r.open || r.n).map((r) => ({ ...r, avg: r.n ? r.days / r.n : null })).sort((a, b) => b.open - a.open || (b.avg ?? 0) - (a.avg ?? 0));
}

// ── Prints ──
export type PState = 'ok' | 'changing' | 'old' | 'not_for_site' | 'void' | 'returned';
export type Print = {
  id: string; project_id: string; document_id: string; revision_id: string; copies: number; location_id: string | null; place: string | null; holder: string | null; handed_on: string; handed_by: string | null; returned_on: string | null; token: string; scans: number; last_scan_at: string | null;
  number: string; title: string; discipline: string | null; rev: string; location_code: string | null; location_name: string | null; valid_rev: string | null; valid_since: string | null; cur_rev: string | null; state: PState;
};
export const PSTATE_NAME: Record<PState, string> = L({ ok: 'Valid', changing: 'Valid, a new one is on the way', old: 'Old', not_for_site: 'Not released for the site', void: 'Document withdrawn', returned: 'Came back' });
export const PSTATE_TONE: Record<PState, Tone> = { ok: 'ok', changing: 'gold', old: 'danger', not_for_site: 'warn', void: 'danger', returned: 'muted' };
/** Copies that must be collected. */
export const mustCollect = (p: Pick<Print, 'state'>) => p.state === 'old' || p.state === 'void';

// ── A list pasted from Excel ──
export type Row = { number?: string; title?: string; discipline?: string; doc_type?: string; area?: string; first_on?: string; approval_on?: string; site_on?: string; weight?: number };
const TITLES: [keyof Row, RegExp][] = [
  ['number', /^(document|drawing|doc|çizim|doküman|belge|pafta)?\s*(no|nr|number|numarası|numara)\.?$/], ['title', /^(title|name|description|drawing|adı|ad|başlık|çizim|çizim adı|pafta adı|doküman adı|açıklama)$/],
  ['discipline', /^(discipline|disiplin)$/], ['doc_type', /^(type|doc type|tür|tip|çeşit|doküman türü)$/], ['area', /^(area|zone|block|bölge|alan|blok|bölüm)$/],
  ['first_on', /^(first issue|issue|ifr|ifa|ilk yayın|ilk çıkış|yayın|plan)( date| tarihi)?$/], ['approval_on', /^(approval|approved|onay)( date| tarihi)?$/], ['site_on', /^(site|ifc|construction|release for the site|saha|imalat|uygulama|sahaya çıkış)( date| tarihi)?$/], ['weight', /^(weight|ağırlık|puan)$/],
];
const low = (s: string) => [s.trim().toLocaleLowerCase('tr'), s.trim().toLowerCase()];
/** 24.12.2026, 24/12/26 or 2026-12-24 → 2026-12-24; anything else is no date. */
export function readDay(v: string): string | null {
  const s = v.trim(), iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s), tr = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})$/.exec(s), p = iso ? [iso[1], iso[2], iso[3]] : tr ? [tr[3].length === 2 ? `20${tr[3]}` : tr[3], tr[2], tr[1]] : null;
  if (!p) return null;
  const out = `${p[0]}-${p[1].padStart(2, '0')}-${p[2].padStart(2, '0')}`, d = new Date(`${out}T00:00:00Z`);
  return Number.isNaN(+d) || d.toISOString().slice(0, 10) !== out ? null : out;
}
/** Rows of a list copied from Excel. The titles decide the columns; without titles: number, title, then the days in order. */
export function parseList(text: string): { rows: Row[]; skipped: number; error?: string } {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim()).map((l) => (l.includes('\t') ? l.split('\t') : l.split(';')).map((c) => c.trim().replace(/^"|"$/g, '')));
  if (!lines.length) return { rows: [], skipped: 0, error: tx('Paste the rows of the list first.') };
  const head = lines[0].map((c) => TITLES.find(([, re]) => low(c).some((x) => re.test(x)))?.[0]), titled = head.filter(Boolean).length >= 2;
  if (titled && !head.includes('title') && !head.includes('number')) return { rows: [], skipped: 0, error: tx('The list needs a column with the drawing name.') };
  const rows: Row[] = []; let skipped = 0;
  for (const cells of titled ? lines.slice(1) : lines) {
    const r: Row = {};
    if (titled) cells.forEach((c, i) => { const k = head[i]; if (!k || !c) return; if (k === 'weight') { const n = Number(c.replace(',', '.')); if (n > 0) r.weight = n; } else if (k.endsWith('_on')) { const d = readDay(c); if (d) (r as any)[k] = d; } else (r as any)[k] = c; });
    else {
      const days = cells.map(readDay).filter((x): x is string => !!x), words = cells.filter((c) => c && !readDay(c));
      if (words.length > 1 && /\d/.test(words[0]) && !/\s\S+\s/.test(words[0])) { r.number = words[0]; r.title = words[1]; } else r.title = words[0];
      if (days.length === 1) r.site_on = days[0]; else [r.first_on, r.approval_on, r.site_on] = days;
    }
    if (r.title || r.number) rows.push(r); else skipped++;
  }
  return rows.length ? { rows, skipped } : { rows, skipped, error: tx('No row with a drawing name was found.') };
}
/** "Mimari", "mimari" and "ARC" are the same discipline. What is not in the organisation's lists takes the chosen one, and is counted so that the person hears it. */
export function toCodes(rows: Row[], lists: { disciplines: { code: string; label: string }[]; types: { code: string; label: string }[] }, chosen: { discipline?: string | null; doc_type?: string | null }) {
  let unknown = 0;
  const find = (list: { code: string; label: string }[], v?: string) => { if (!v) return undefined; const w = low(v), c = list.find((x) => [x.code, x.label, ...x.label.split('/')].some((n) => low(n).some((t) => w.includes(t)))); if (!c) unknown++; return c?.code; };
  return { rows: rows.map((r) => ({ ...r, discipline: find(lists.disciplines, r.discipline) ?? chosen.discipline ?? undefined, doc_type: find(lists.types, r.doc_type) ?? chosen.doc_type ?? undefined })), unknown };
}
