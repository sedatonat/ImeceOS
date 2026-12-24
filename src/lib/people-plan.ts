import { addDays, dayDiff } from './claims';
import { addMonths } from './camp';
import { L } from './tx';

// Headcount of the sites, recruitment, and the list for people who start or leave (0144): pure calculations, no I/O.

// ── Headcount ──
export type Board = { months: { p: string; t: string; m: string; n: number }[]; last: { p: string; t: string; n: number; d: string }[]; cards: Record<string, number> };
export type Plan = { project_id: string; trade: string; month: string; planned: number };
/** The order in which a site is read: rough work first, then pipes, cables and machines. */
export const TRADES = ['formwork', 'rebar', 'concrete', 'mason', 'general', 'helper', 'electrician', 'fitter', 'welder', 'operator', 'rigger', 'foreman', 'engineer'];
export const byTrade = (a: string, b: string) => (TRADES.indexOf(a) + 1 || 99) - (TRADES.indexOf(b) + 1 || 99) || a.localeCompare(b);
export const planOf = (plan: Plan[], project: string, trade: string, month: string) => plan.find((x) => x.project_id === project && x.trade === trade && x.month === month)?.planned ?? null;
export const nowOf = (board: Board, project: string, trade: string) => board.last.find((x) => x.p === project && x.t === trade)?.n ?? 0;

export type Gap = { project: string; trade: string; plan: number; now: number; gap: number };
/** Per project and trade: planned for a month less those on site now. Above zero people are missing. Below zero they become free, but only as many as the two months after do not need again. */
export function gaps(plan: Plan[], board: Board, month: string, projects?: string[]): Gap[] {
  const by = new Map(plan.map((x) => [`${x.project_id}|${x.trade}|${x.month}`, x.planned])), later = [addMonths(month, 1), addMonths(month, 2)];
  return plan.filter((x) => x.month === month && (!projects || projects.includes(x.project_id))).map((x) => {
    const now = nowOf(board, x.project_id, x.trade), most = Math.max(x.planned, ...later.map((m) => by.get(`${x.project_id}|${x.trade}|${m}`) ?? 0));
    return { project: x.project_id, trade: x.trade, plan: x.planned, now, gap: x.planned >= now ? x.planned - now : Math.min(0, most - now) };
  });
}
export type Swap = { trade: string; from: string; to: string; n: number; abroad: boolean };
/** People who become free on one site and are missing on another, the same country first. A handful is not worth a move. */
export function swaps(list: Gap[], country: (project: string) => string | null, least = 3): Swap[] {
  const out: Swap[] = [];
  for (const trade of [...new Set(list.map((g) => g.trade))]) {
    const need = list.filter((g) => g.trade === trade && g.gap >= least).map((g) => ({ p: g.project, n: g.gap })).sort((a, b) => b.n - a.n), free = list.filter((g) => g.trade === trade && g.gap <= -least).map((g) => ({ p: g.project, n: -g.gap })).sort((a, b) => b.n - a.n);
    for (const abroad of [false, true]) for (const to of need) for (const from of free) {
      if ((country(from.p) !== country(to.p)) !== abroad) continue;
      const n = Math.min(to.n, from.n);
      if (n >= least) { out.push({ trade, from: from.p, to: to.p, n, abroad }); to.n -= n; from.n -= n; }
    }
  }
  return out.sort((a, b) => Number(a.abroad) - Number(b.abroad) || b.n - a.n);
}

// ── Recruitment ──
export type OStatus = 'asked' | 'open' | 'filled' | 'cancelled';
export type Stage = 'new' | 'talk' | 'offer' | 'hired' | 'refused';
export type Opening = { id: string; number: string; title: string; trade: string | null; project_id: string | null; unit_id: string | null; people: number; needed_on: string; reason: 'new' | 'replace'; detail: string | null; status: OStatus; owner_id: string | null; answer: string | null; opened_on: string | null; closed_on: string | null; created_by: string | null; created_at: string };
export type Candidate = { id: string; opening_id: string; name: string; phone: string | null; source: string; stage: Stage; stage_on: string; refused_by: 'us' | 'them' | null; note: string | null; employee_id: string | null; forgotten: boolean; created_at: string };
export const OSTATUS_NAME: Record<OStatus, string> = L({ asked: 'Waiting for a decision', open: 'We are looking', filled: 'Found', cancelled: 'Not granted' });
export const STAGE_NAME: Record<Stage, string> = L({ new: 'Applied', talk: 'Interview', offer: 'Offer made', hired: 'Said yes', refused: 'Did not work out' });
export const STAGES: Stage[] = ['new', 'talk', 'offer', 'hired', 'refused'];
export const SOURCE_NAME: Record<string, string> = L({ referral: 'Recommended by us', portal: 'Job site', agency: 'Employment agency', former: 'Worked for us before', walkin: 'Came to the gate', other: 'Other' });
export const running = (c: Candidate) => c.stage === 'new' || c.stage === 'talk' || c.stage === 'offer';
/** A candidate who has heard nothing for a week. */
export const waits = (c: Candidate, today: string) => running(c) && dayDiff(c.stage_on, today) >= 7;
export const found = (o: Opening, list: Candidate[]) => list.filter((c) => c.opening_id === o.id && c.stage === 'hired').length;

// ── People who start, people who leave ──
export type MoveKind = 'join' | 'leave';
export type Dept = 'hr' | 'it' | 'hse' | 'camp' | 'site' | 'finance';
export type Rule = { id: string; kind: MoveKind; dept: Dept; who: 'all' | 'office' | 'site'; code: string | null; title: string | null; days: number; auto: boolean; sort: number };
export type MoveItem = { r: string; ok: boolean; n: number | null; on: string | null; by: string | null; note: string | null };
export type Mover = { employee_id: string; reg_no: string; name: string; title: string | null; unit: string | null; day: string; office: boolean; closed: boolean; items: MoveItem[] };
export const DEPTS: Dept[] = ['hr', 'hse', 'camp', 'it', 'site', 'finance'];
export const DEPT_NAME: Record<Dept, string> = L({ hr: 'Human Resources', it: 'IT', hse: 'HSE', camp: 'Camp', site: 'Own manager', finance: 'Payroll' });
export const MOVE_NAME: Record<string, string> = L({
  contract: 'Work contract', sgk_in: 'Social security: report the start', sgk_in_site: 'Social security: report the start', health: 'Health report', safety: 'Safety training', gear: 'Protective gear', account_in: 'Account in the program', device_in: 'Computer or phone', bed_in: 'Bed in the camp', card_in: 'Gate card',
  handover: 'Handing over the work', tasks_out: 'Passing on open tasks', tools_out: 'Return of tools', device_out: 'Return of computer and phone', account_out: 'Closing the account', bed_out: 'Emptying the bed', card_out: 'Return of the gate card', sgk_out: 'Social security: report the exit', final_pay: 'Last pay and compensation', certificate: 'Certificate of employment',
});
/** The two items with a fine behind them. */
export const LAW = ['sgk_in', 'sgk_in_site', 'sgk_out'];
export type IState = 'done' | 'late' | 'now' | 'later';
export type Item = MoveItem & { rule: Rule; name: string; due: string; state: IState };
export function itemsOf(m: Mover, rules: Map<string, Rule>, today: string, dept?: Dept): Item[] {
  return m.items.flatMap((i) => {
    const rule = rules.get(i.r);
    if (!rule || (dept && rule.dept !== dept)) return [];
    const due = addDays(m.day, rule.days), state: IState = i.ok ? 'done' : due < today ? 'late' : dayDiff(today, due) <= 3 ? 'now' : 'later';
    return [{ ...i, rule, name: rule.title ?? MOVE_NAME[rule.code ?? ''] ?? rule.code ?? '', due, state }];
  });
}
export const months = (from: string, n: number) => Array.from({ length: n }, (_, i) => addMonths(from, i));
