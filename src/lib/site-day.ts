// The day on site (0147): extra-work tickets, the result of a crew, talks before work. Pure functions, no I/O here.
import { addDays, dayDiff } from './claims';
import { L } from './tx';

// ── Extra-work tickets ──
export type TicketStatus = 'open' | 'signed' | 'refused' | 'passed' | 'dropped';
export type LineKind = 'labour' | 'machine' | 'material';
export type Ticket = {
  id: string; project_id: string; number: string; side: 'client' | 'firm'; vendor_id: string | null; work_date: string; crew: string | null; place: string | null; work: string; asked_by: string | null; instruction_id: string | null;
  status: TicketStatus; signer: string | null; signer_role: string | null; signed_at: string | null; signed_how: 'screen' | 'paper' | null; signature: string | null; reason: string | null;
  currency: string; markup_pct: number; event_id: string | null; passed_on: string | null; created_by: string | null; created_at: string;
};
export type TicketLine = { id: string; ticket_id: string; sort: number; kind: LineKind; what: string; people: number | null; qty: number; unit: string; total: number };
export const TICKET_STATUS: Record<TicketStatus, string> = L({ open: 'Not signed yet', signed: 'Signed', refused: 'They would not sign', passed: 'Part of a change', dropped: 'Closed without a claim' });
export const LINE_KIND: Record<LineKind, string> = L({ labour: 'People', machine: 'Machine', material: 'Material' });

/** A ticket is signed on the day itself; one night is allowed. */
export const lateToSign = (t: Pick<Ticket, 'status' | 'work_date'>, today: string) => t.status === 'open' && dayDiff(t.work_date, today) > 1;
/** Signed or refused for five days and still not a change: work we may be doing for free. */
export const lateToPass = (t: Pick<Ticket, 'status' | 'work_date'>, today: string) => (t.status === 'signed' || t.status === 'refused') && dayDiff(t.work_date, today) > 5;
/** Man-hours and machine hours of a ticket. */
export function ticketHours(lines: Pick<TicketLine, 'kind' | 'total'>[]) {
  const of = (k: LineKind) => lines.filter((l) => l.kind === k).reduce((a, l) => a + Number(l.total), 0);
  return { labour: of('labour'), machine: of('machine'), material: lines.filter((l) => l.kind === 'material').length };
}

// ── The result of a crew ──
export type Result = { project_id: string; work_date: string; crew: string; trade: string | null; vendor_id: string | null; people: number; spent: number; extra: number; earned: number | null; lost: number | null; reason: string | null };
export type SiteDay = { project_id: string; work_date: string; people: number; spent: number; measured: number; earned: number; crews: number; measured_crews: number };
/** Hours won (+) or lost (−): what the finished work should have taken, less what it took. Null when nobody wrote a quantity. */
export const balance = (r: Pick<Result, 'spent' | 'extra' | 'earned'>) => (r.earned === null ? null : r.earned - (r.spent - r.extra));
export type Verdict = 'won' | 'level' | 'lost' | 'none';
/** Within 3 percent either way the day went as planned. */
export function verdict(earned: number | null, spent: number): Verdict {
  if (earned === null || spent <= 0) return 'none';
  const d = (earned - spent) / spent;
  return d > 0.03 ? 'won' : d < -0.03 ? 'lost' : 'level';
}
export function sumDay(list: Pick<Result, 'people' | 'spent' | 'extra' | 'earned'>[]) {
  const seen = list.filter((r) => r.earned !== null), net = (l: typeof list) => l.reduce((a, r) => a + r.spent - r.extra, 0), spent = net(list), measured = net(seen), earned = seen.reduce((a, r) => a + r.earned!, 0);
  return { people: list.reduce((a, r) => a + r.people, 0), spent, extra: list.reduce((a, r) => a + r.extra, 0), measured, earned, balance: earned - measured, share: spent > 0 ? measured / spent : 0, crews: list.length, seen: seen.length };
}
/** The last `n` days up to `day`, oldest first. */
export const lastDays = (day: string, n: number) => Array.from({ length: n }, (_, i) => addDays(day, i - n + 1));
/** One line for the reasons of lost hours, most hours first. */
export function topReasons(list: { reason: string; hours: number; times: number }[]) {
  const m = new Map<string, { reason: string; hours: number; times: number }>();
  for (const r of list) { const x = m.get(r.reason) ?? { reason: r.reason, hours: 0, times: 0 }; x.hours += Number(r.hours); x.times += r.times; m.set(r.reason, x); }
  return [...m.values()].sort((a, b) => b.hours - a.hours || b.times - a.times);
}
/** How far the real figure is from the norm, in percent: +12 = it takes 12 percent more hours than planned. */
export const drift = (norm: number, real: number) => (norm > 0 ? ((real - norm) / norm) * 100 : 0);

// ── Talks before work ──
export type Topic = { id: string; code: string; title: string; title_en: string | null; points: string; points_en: string | null; permits: string[]; words: string[]; weather: string[]; is_active: boolean };
export type Talk = { id: string; project_id: string; held_on: string; topic_id: string | null; title: string; crew: string | null; led_by: string; people: number; names: string | null; minutes: number; note: string | null; created_by: string | null };
export type Advice = { project_id: string; topic_id: string; score: number; permits: number; events: number; weather: string | null; last_on: string | null };
export type Crew = { project_id: string; crew: string; trade: string | null; vendor_id: string | null; people: number; last_day: string };
/** Kinds of work permit, as in the permit register. */
export const PERMIT_TYPE: Record<string, string> = L({ hot: 'Hot work', height: 'Work at height', confined: 'Confined space', excavation: 'Excavation', electrical: 'Electrical / LOTO', lifting: 'Critical lift', general: 'General' });
export const WEATHER_TAG: Record<string, string> = L({ hot: 'hot weather', cold: 'frost or snow', wet: 'rain or snow', wind: 'strong wind' });
export const topicTitle = (t: Topic, lang: string) => (lang === 'en' && t.title_en) || t.title;
export const topicPoints = (t: Topic, lang: string) => ((lang === 'en' && t.points_en) || t.points).split('\n').map((p) => p.trim()).filter(Boolean);

/** Talks a crew heard in each of the last `weeks` periods of seven days, oldest first. A talk without a crew was for everybody. */
export function heard(crew: Pick<Crew, 'project_id' | 'crew'>, talks: Pick<Talk, 'project_id' | 'crew' | 'held_on'>[], today: string, weeks = 4): number[] {
  const out = Array.from({ length: weeks }, () => 0);
  for (const t of talks) {
    if (t.project_id !== crew.project_id || (t.crew && t.crew !== crew.crew)) continue;
    const w = Math.floor(dayDiff(t.held_on, today) / 7);
    if (w >= 0 && w < weeks) out[weeks - 1 - w] += 1;
  }
  return out;
}
/** Crews on site that heard nothing in the last seven days. */
export const silent = (crews: Crew[], talks: Pick<Talk, 'project_id' | 'crew' | 'held_on'>[], today: string) => crews.filter((c) => heard(c, talks, today, 1)[0] === 0);
