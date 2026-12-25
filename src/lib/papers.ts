// Who needs which paper (0168): the table of trainings and papers. Pure functions, no I/O here.
import { L } from './tx';

export type Paper = { id: string; name: string; kind: 'training' | 'office'; months: number | null; lead_days: number; scope: 'all' | 'titles' | 'holders'; titles: string[]; is_active: boolean };
export type PaperState = 'ok' | 'soon' | 'expired' | 'missing' | 'exempt';
export type PaperGap = { project_id: string | null; paper_id: string; need: number; ok: number; soon: number; expired: number; missing: number; exempt: number; booked: number };
export type PaperCell = { paper: string; state: PaperState; until: string | null; booked: string | null; training: string | null; asked: string | null; expected: string | null };
export type PaperPerson = { employee_id: string; name: string; reg_no: string; title: string | null; gaps: number; cells: PaperCell[] };
export type Training = { id: string; paper_id: string; project_id: string | null; day: string; place: string | null; trainer: string | null; seats: number | null; note: string | null; held_on: string | null; dropped_on: string | null; people: { employee_id: string; came: boolean | null }[] };

export const PAPER_STATE: Record<PaperState, string> = L({ ok: 'Valid', soon: 'Runs out soon', expired: 'Has run out', missing: 'Never had one', exempt: 'Not needed' });
export const PAPER_KIND: Record<Paper['kind'], string> = L({ training: 'We hold a training', office: 'An office gives it' });
export const PAPER_SCOPE: Record<Paper['scope'], string> = L({ all: 'Everybody', titles: 'These jobs', holders: 'Whoever already has one' });
export const STATE_TONE: Record<PaperState, 'ok' | 'gold' | 'danger' | 'warn' | 'muted'> = { ok: 'ok', soon: 'gold', expired: 'danger', missing: 'warn', exempt: 'muted' };

/** People who may not do their job as things stand: the paper has run out or was never there. */
export const open = (g: Pick<PaperGap, 'expired' | 'missing'>) => g.expired + g.missing;
const none = (project_id: string | null, paper_id: string): PaperGap => ({ project_id, paper_id, need: 0, ok: 0, soon: 0, expired: 0, missing: 0, exempt: 0, booked: 0 });
export const addGap = (a: PaperGap, b: PaperGap): PaperGap => ({ ...a, need: a.need + b.need, ok: a.ok + b.ok, soon: a.soon + b.soon, expired: a.expired + b.expired, missing: a.missing + b.missing, exempt: a.exempt + b.exempt, booked: a.booked + b.booked });
export const sumGaps = (list: PaperGap[], project: string | null = null, paper = '') => list.reduce(addGap, none(project, paper));
/** One row per site, the most gaps first; the head office (no site) stands last. */
export function gapRows(gaps: PaperGap[], papers: Pick<Paper, 'id'>[]) {
  const sites = [...new Set(gaps.map((g) => g.project_id))];
  return sites.map((id) => { const mine = gaps.filter((g) => g.project_id === id); return { id, sum: sumGaps(mine, id), cells: papers.map((p) => mine.find((g) => g.paper_id === p.id) ?? null) }; })
    .sort((a, b) => Number(a.id === null) - Number(b.id === null) || open(b.sum) - open(a.sum) || b.sum.need - a.sum.need);
}
/** Whom a training is for: no valid paper and not booked yet first, then those whose paper runs out soon. */
export const wants = (c: PaperCell | undefined) => !!c && !c.booked && !c.asked && (c.state === 'expired' || c.state === 'missing');
export const could = (c: PaperCell | undefined) => !!c && (c.state === 'expired' || c.state === 'missing' || c.state === 'soon');

export type TrainingState = 'late' | 'today' | 'planned' | 'held' | 'dropped';
export const trainingState = (t: Pick<Training, 'day' | 'held_on' | 'dropped_on'>, today: string): TrainingState => (t.held_on ? 'held' : t.dropped_on ? 'dropped' : t.day < today ? 'late' : t.day === today ? 'today' : 'planned');
export const TRAINING_STATE: Record<TrainingState, string> = L({ late: 'Papers not entered yet', today: 'Is today', planned: 'Is planned', held: 'Took place', dropped: 'Called off' });
export const TRAINING_TONE: Record<TrainingState, 'danger' | 'gold' | 'info' | 'ok' | 'muted'> = { late: 'danger', today: 'gold', planned: 'info', held: 'ok', dropped: 'muted' };
