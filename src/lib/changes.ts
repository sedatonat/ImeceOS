// What changed (0169): the two days of a meeting laid side by side, project by project: the end of the work, the cost, the risks, the decisions.
import { isLate, type Decision } from './board';
import { addDays, dayDiff } from './claims';
import { istDay } from './day';
import { addMonths } from './finance';
import { expected, growth, type Look, type Risk } from './risks';

export type Finish = { project_id: string; was: string | null; is_now: string | null; planned: string | null; moved: number };
export type Moved = { code: string; name: string | null; was: string; is_now: string | null; moved_at: string | null; moved_by: string | null };
export type CodeCost = { code: string; rb: number; act: number; eac: number };
export type CostRecord = { project_id: string; period: string; revised_budget: number | null; actual: number | null; eac: number | null; revenue: number | null; data: CodeCost[] };
export type Word = { id: string; project_id: string; body: string; written_by: string | null; written_at: string };
export type ClientChange = { id: string; project_id: string; number: string | null; title: string; approved_at: string; days: number; amount: number; currency: string };
export type RiskMove = { risk: Risk; what: 'new' | 'up' | 'down' | 'happened' | 'closed'; was: number | null; now: number | null };
export type Change = {
  id: string; finish: Finish | null; days: number | null; cost: { was: CostRecord; is: CostRecord; delta: number; pct: number } | null; record: CostRecord | null;
  risks: RiskMove[]; taken: Decision[]; waiting: Decision[]; late: Decision[]; clients: ClientChange[]; word: Word | null;
};

export const monthEnd = (period: string) => addDays(`${addMonths(period.slice(0, 7), 1)}-01`, -1);
/** The days a meeting can look back to: one week, two weeks, the last six month ends. */
export const lookBacks = (today: string) => [...new Set([addDays(today, -7), addDays(today, -14), ...Array.from({ length: 6 }, (_, i) => monthEnd(addMonths(today.slice(0, 7), -1 - i)))])].sort().reverse();
/** Where the page starts: the month end before the newest cost record, so that the cost has something to stand against. */
export function startDay(today: string, records: Pick<CostRecord, 'period'>[]): string {
  const newest = records.map((r) => r.period).sort().at(-1), day = newest ? monthEnd(addMonths(newest, -1)) : monthEnd(addMonths(today.slice(0, 7), -1));
  return lookBacks(today).includes(day) ? day : monthEnd(addMonths(today.slice(0, 7), -1));
}

/** The newest month-end record of a project, and the last one that was already there on that day. */
export function costPair(records: CostRecord[], project: string, since: string): { was: CostRecord | null; is: CostRecord | null } {
  const mine = records.filter((r) => r.project_id === project && r.eac !== null).sort((a, b) => a.period.localeCompare(b.period));
  const is = mine.at(-1) ?? null, was = mine.filter((r) => monthEnd(r.period) <= since).at(-1) ?? null;
  return { is, was: was === is ? null : was };
}
/** Which cost codes carried the change, the greatest first. */
export function costMoves(was: CostRecord, is: CostRecord): { code: string; was: number; is: number; delta: number }[] {
  const codes = [...new Set([...was.data, ...is.data].map((d) => d.code))], of = (r: CostRecord, code: string) => r.data.find((d) => d.code === code)?.eac ?? 0;
  return codes.map((code) => ({ code, was: of(was, code), is: of(is, code), delta: of(is, code) - of(was, code) })).filter((c) => Math.abs(c.delta) >= 1).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.code.localeCompare(b.code));
}

/** New risks, risks that grew or shrank since the day, and those that ended. A risk that was only looked at again is no news. */
export function riskMoves(risks: Risk[], looks: Look[], since: string): RiskMove[] {
  const before = new Map<string, Look>();
  for (const l of [...looks].sort((a, b) => a.on_day.localeCompare(b.on_day) || a.created_at.localeCompare(b.created_at))) if (l.on_day <= since) before.set(l.risk_id, l);
  const order = { happened: 0, new: 1, up: 2, down: 3, closed: 4 };
  return risks.flatMap((risk): RiskMove[] => {
    const old = before.get(risk.id), was = old ? expected(old) : null;
    if (risk.status !== 'open') return risk.ended_on && risk.ended_on > since ? [{ risk, what: risk.status, was, now: risk.status === 'happened' ? risk.real_amount : 0 }] : [];
    if (!old) return istDay(risk.created_at) > since ? [{ risk, what: 'new', was: null, now: expected(risk) }] : [];
    const d = growth(old, risk);
    return d ? [{ risk, what: d > 0 ? 'up' : 'down', was, now: expected(risk) }] : [];
  }).sort((a, b) => order[a.what] - order[b.what] || (b.now ?? 0) - (a.now ?? 0) || a.risk.number.localeCompare(b.risk.number));
}

export type Records = { finishes: Finish[]; costs: CostRecord[]; risks: Risk[]; looks: Look[]; decisions: Decision[]; clients: ClientChange[]; words: Word[] };
/** Everything about one project since that day; `null` stands for the company itself. */
export function changeOf(project: string | null, since: string, today: string, r: Records): Change {
  const finish = r.finishes.find((f) => f.project_id === project) ?? null, pair = project ? costPair(r.costs, project, since) : { was: null, is: null }, mine = r.decisions.filter((d) => d.project_id === project);
  const delta = pair.was && pair.is ? pair.is.eac! - pair.was.eac! : 0;
  return {
    id: project ?? '', finish, days: finish?.was && finish.is_now ? dayDiff(finish.was, finish.is_now) : null, record: pair.is,
    cost: pair.was && pair.is ? { was: pair.was, is: pair.is, delta, pct: pair.was.eac ? (delta / pair.was.eac) * 100 : 0 } : null,
    risks: riskMoves(r.risks.filter((x) => x.project_id === project), r.looks, since),
    taken: mine.filter((d) => d.decided_on && d.decided_on > since && ['decided', 'done', 'rejected'].includes(d.status)).sort((a, b) => b.decided_on!.localeCompare(a.decided_on!)),
    waiting: mine.filter((d) => d.status === 'waiting').sort((a, b) => (a.needed_on ?? '9').localeCompare(b.needed_on ?? '9')), late: mine.filter((d) => isLate(d, today)),
    clients: r.clients.filter((c) => c.project_id === project && istDay(c.approved_at) > since).sort((a, b) => b.approved_at.localeCompare(a.approved_at)),
    word: r.words.filter((w) => w.project_id === project).sort((a, b) => b.written_at.localeCompare(a.written_at))[0] ?? null,
  };
}
/** Cost moves a little every month: less than a tenth of a percent is no news. */
export const costNews = (c: Change) => !!c.cost && Math.abs(c.cost.pct) >= 0.1;
export const quiet = (c: Change) => !c.days && !costNews(c) && !c.risks.length && !c.taken.length && !c.clients.length;
/** The longest delay first, then the greatest extra cost. */
export const byNews = (a: Change, b: Change) => (b.days ?? 0) - (a.days ?? 0) || (b.cost?.pct ?? 0) - (a.cost?.pct ?? 0) || b.risks.length - a.risks.length || a.id.localeCompare(b.id);
export const countRisks = (c: Change, ...what: RiskMove['what'][]) => c.risks.filter((r) => what.includes(r.what)).length;
