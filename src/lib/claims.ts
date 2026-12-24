// Contracts and claims (0140): the time limits of each contract form, what is lost when one passes, and the text of the letters.
import { tx, L } from './tx';
import { fmtDay } from './format';
import type { Lang } from './i18n';

export type Form = 'fidic2017' | 'fidic1999' | 'public' | 'private';
export type ClaimStep = 'notice' | 'detail' | 'update' | 'final' | 'answer';
export type Purpose = 'notice' | 'detail' | 'update' | 'final' | 'confirm';
export type Kind = 'claim' | 'instruction' | 'case' | 'contract' | 'paper' | 'bond' | 'official';
export type Silence = 'accepted' | 'withdrawn';
export type Deadline = { kind: Kind; id: string; project_id: string | null; number: string | null; title: string; step: string; due: string; owner_id: string | null; note: string | null };

export const FORMS: Record<Form, string> = L({ fidic2017: 'FIDIC 2017', fidic1999: 'FIDIC 1999', public: 'Public works contract (Türkiye)', private: 'Private contract' });
export type Terms = { notice_days: number; claim_days: number | null; answer_days: number | null; confirm_days: number; silence_days: number | null; silence_means: Silence | null; quantity_limit_pct: number | null };
/** What each form starts with; every number can be changed for one contract. Sources: FIDIC 2017 cl. 3.5 and 20.2, FIDIC 1999 cl. 3.3 and 20.1, Yapım İşleri Genel Şartnamesi art. 14, 21 and 29. */
export const PRESETS: Record<Form, Terms> = {
  fidic2017: { notice_days: 28, claim_days: 84, answer_days: 42, confirm_days: 1, silence_days: 7, silence_means: 'withdrawn', quantity_limit_pct: null },
  fidic1999: { notice_days: 28, claim_days: 42, answer_days: 42, confirm_days: 2, silence_days: 2, silence_means: 'accepted', quantity_limit_pct: null },
  public: { notice_days: 20, claim_days: null, answer_days: null, confirm_days: 15, silence_days: null, silence_means: null, quantity_limit_pct: 20 },
  private: { notice_days: 28, claim_days: 84, answer_days: 42, confirm_days: 2, silence_days: null, silence_means: null, quantity_limit_pct: null },
};

export const KINDS: Kind[] = ['claim', 'instruction', 'case', 'contract', 'paper', 'bond', 'official'];   // the dearest first
export const KIND_NAME: Record<Kind, string> = L({ claim: 'Claims', instruction: 'Verbal instructions', case: 'Disputes', contract: 'Completion dates', paper: 'Papers', bond: 'Guarantees', official: 'Official letters' });
export const PAPER_KINDS = L({ insurance: 'Insurance', permit: 'Permit', licence: 'Operating licence', power_of_attorney: 'Power of attorney', registration: 'Registration', lease: 'Lease', other: 'Other' }) as Record<string, string>;
export const CASE_KINDS = L({ lawsuit: 'Lawsuit', enforcement: 'Debt enforcement', arbitration: 'Arbitration', board: 'Dispute board', mediation: 'Mediation', labour: 'Labour case', tax: 'Tax case' }) as Record<string, string>;
export const CASE_STATUS = L({ open: 'Open', won: 'Won', lost: 'Lost', settled: 'Settled', closed: 'Closed' }) as Record<string, string>;
export const CASE_STEPS = L({ hearing: 'Hearing', filing: 'Petition', expert: 'Expert report', decision: 'Decision', payment: 'Payment', note: 'Note' }) as Record<string, string>;
export const GIVEN_BY = L({ client: 'Client', consultant: 'Consultant', other: 'Other' }) as Record<string, string>;
export const INSTRUCTION_STATUS = L({ open: 'Not in writing', sent: 'Letter sent', accepted: 'Confirmed', rejected: 'Withdrawn', cancelled: 'Cancelled' }) as Record<string, string>;
export const CLAIM_STATUS = L({ none: 'No notice yet', notified: 'Notice given', submitted: 'Claim submitted', under_review: 'Under review', agreed: 'Settled', rejected: 'Rejected', disputed: 'In dispute' }) as Record<string, string>;
export const EVIDENCE = L({ daily_report: 'Daily report', machine: 'Machine hours', letter: 'Letter', instruction: 'Instruction', photo: 'Photo', minutes: 'Minutes', programme: 'Work programme', cost: 'Cost record', other: 'Other' }) as Record<string, string>;
export const STEP_NAME: Record<ClaimStep, string> = L({ notice: 'Give notice', detail: 'Send the detailed claim', update: 'Monthly update', final: 'Final claim', answer: 'Wait for the answer' });
export const LETTER_NAME: Record<Purpose, string> = L({ notice: 'Notice of claim', detail: 'Detailed claim', update: 'Monthly update', final: 'Final claim', confirm: 'Confirmation of a verbal instruction' });

export const dayDiff = (from: string, to: string) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 864e5);
export const addDays = (d: string, n: number) => new Date(Date.parse(d.slice(0, 10)) + n * 864e5).toISOString().slice(0, 10);

export type Bucket = 'late' | 'week' | 'month' | 'later';
export const bucketOf = (left: number): Bucket => (left < 0 ? 'late' : left <= 7 ? 'week' : left <= 30 ? 'month' : 'later');
/** Passed dates: the dearest kind first and, within it, the ones that can still be argued. Coming dates: by day. */
export function groupDeadlines<T extends { kind: Kind; due: string }>(list: T[], today: string) {
  const g: Record<Bucket, (T & { left: number })[]> = { late: [], week: [], month: [], later: [] };
  for (const d of list) { const left = dayDiff(today, d.due); g[bucketOf(left)].push({ ...d, left }); }
  const rank = (k: Kind) => KINDS.indexOf(k);
  g.late.sort((a, b) => rank(a.kind) - rank(b.kind) || b.left - a.left);
  for (const k of ['week', 'month', 'later'] as const) g[k].sort((a, b) => a.left - b.left || rank(a.kind) - rank(b.kind));
  return g;
}

/** What it costs to miss the date, in one sentence. */
export function lossOf(d: { kind: Kind; step: string; note?: string | null }, form: Form = 'fidic2017', silence?: Silence | null): string {
  if (d.kind === 'claim') {
    if (d.step === 'notice') return form === 'public' ? tx('This cause can no longer be used for extra time') : tx('The right to extra time and money is lost');
    if (d.step === 'detail') return form === 'fidic1999' ? tx('The claim is weakened and may be cut') : tx('The notice lapses and the claim falls');
    if (d.step === 'update') return tx('Days without an update may not be counted');
    if (d.step === 'final') return tx('The total stays open and is not paid');
    return tx('Their time is over: remind them in writing or start a dispute');
  }
  if (d.kind === 'instruction') {
    if (d.step === 'confirm') return tx('Nobody can prove who ordered the work');
    return silence === 'withdrawn' ? tx('Without an answer the instruction counts as withdrawn: do not do the work') : tx('Without an answer the instruction counts as confirmed');
  }
  if (d.kind === 'contract') return tx('The delay penalty starts');
  if (d.kind === 'case') return d.note || tx('The right to answer or appeal may be lost');
  if (d.kind === 'bond') return d.step.endsWith('_given') ? tx('The client can cash it if it is not extended') : tx('We are left without security');
  if (d.kind === 'official') return tx('A fine or a stop of work may follow');
  return d.note || (d.step === 'insurance' ? tx('The next loss is ours') : d.step === 'power_of_attorney' ? tx('That person can no longer sign for us') : tx('The work it allows must stop'));
}
export const deadlineLink = (d: { kind: Kind; id: string }) => ({
  claim: `/app/contracts/claims/${d.id}`, instruction: `/app/contracts/instructions?id=${d.id}`, case: `/app/contracts/cases?id=${d.id}`, paper: `/app/contracts/papers?id=${d.id}`,
  contract: `/app/contracts/terms?id=${d.id}`, bond: `/app/cost/bonds?id=${d.id}`, official: `/app/site/talimat?id=${d.id}`,
})[d.kind];
/** What has to be done, as a short order. */
export const deadlineTask = (d: { kind: Kind; step: string }): string => {
  if (d.kind === 'claim') return STEP_NAME[d.step as ClaimStep];
  if (d.kind === 'instruction') return d.step === 'confirm' ? tx('Put it in writing') : tx('Wait for their answer');
  return { contract: tx('Finish the work'), paper: tx('Renew'), bond: d.step.endsWith('_given') ? tx('Extend or get it back') : tx('Ask for an extension'), case: tx('Get ready'), official: tx('Answer') }[d.kind as 'contract'];
};

export type Claim = {
  id: string; project_id: string; number: string; title: string; status: string; aware_date: string | null; notice_due: string | null; notice_date: string | null; claim_status: string;
  continuing: boolean; effects_end_on: string | null; submitted_on: string | null; last_update_on: string | null; final_on: string | null; answered_on: string | null; claim_days: number | null; answer_days: number | null;
  step: ClaimStep | null; due: string | null;
};
export type Stage = { key: ClaimStep | 'aware' | 'result'; label: string; on: string | null; due: string | null; state: 'done' | 'late' | 'current' | 'todo' | 'bad' };
/** The life of a claim as a row of stages. "late" = done after its date, or its date has passed. */
export function stagesOf(c: Claim, today: string): Stage[] {
  const out: Stage[] = [{ key: 'aware', label: tx('Became aware'), on: c.aware_date, due: null, state: c.aware_date ? 'done' : 'current' }];
  const past = ['submitted', 'under_review', 'agreed', 'rejected', 'disputed'].includes(c.claim_status), over = ['agreed', 'rejected', 'disputed'].includes(c.claim_status) || c.status === 'closed';
  const add = (key: ClaimStep, label: string, on: string | null, due: string | null, done: boolean) =>
    out.push({ key, label, on, due, state: done ? (on && due && on > due ? 'late' : 'done') : c.step === key ? (due && due < today ? 'late' : 'current') : 'todo' });
  add('notice', tx('Our notice'), c.notice_date, c.notice_due, !!c.notice_date);
  add('detail', tx('Detailed claim'), c.submitted_on, c.aware_date && c.claim_days ? addDays(c.aware_date, c.claim_days) : null, !!c.submitted_on || past);
  if (c.continuing) add(c.effects_end_on ? 'final' : 'update', c.effects_end_on ? tx('Final claim') : tx('Monthly updates'), c.effects_end_on ? c.final_on : c.last_update_on, c.step === 'final' || c.step === 'update' ? c.due : null, !!c.final_on);
  add('answer', tx('Their answer'), c.answered_on, c.step === 'answer' ? c.due : null, !!c.answered_on || over);
  out.push({ key: 'result', label: over && c.claim_status !== 'none' ? CLAIM_STATUS[c.claim_status] : tx('Result'), on: null, due: null, state: c.claim_status === 'agreed' ? 'done' : ['rejected', 'disputed'].includes(c.claim_status) ? 'bad' : 'todo' });
  return out;
}

/** Penalty if the work ends when the programme says: days late × daily rate, up to the cap. */
export function penalty(k: { end: string | null; granted: number; forecast: string | null; amount: number; ratePct: number | null; capPct: number | null }) {
  if (!k.end) return { end: null, days: 0, amount: 0, capped: false };
  const end = addDays(k.end, k.granted), days = k.forecast ? Math.max(0, dayDiff(end, k.forecast)) : 0;
  const raw = k.amount * days * (k.ratePct ?? 0) / 100, cap = k.capPct === null ? Infinity : k.amount * k.capPct / 100;
  return { end, days, amount: Math.min(raw, cap), capped: raw > cap };
}

/** Days the site stood still, from the hours in the daily reports. */
export const lostDays = (days: { stopped: number | null }[], workday = 10) => days.reduce((a, d) => a + Math.min(1, Number(d.stopped ?? 0) / workday), 0);

/** "Clause 14.3", "Madde 14.3" and "14.3" are the same clause; only the number goes into a sentence. */
export const clauseNo = (c: string) => c.trim().replace(/^(sub-?clause|clause|cl\.|article|art\.|madde|md\.)\s+/i, '');
/** A daily report that says "no delay" is not a trace of the event. */
export const saysDelay = (s: string | null | undefined) => !!s && !/^\s*(gecikme yok|yok|no delays?|none|-)\s*\.?\s*$/i.test(s);
/** The weekly rest day of a site: a weekday that almost never has a daily report (Sunday here, Friday there). */
export function restDays(days: { day: string; report_id: string | null }[]): Set<number> {
  const all = Array(7).fill(0), none = Array(7).fill(0);
  for (const d of days) { const w = new Date(`${d.day}T12:00:00Z`).getUTCDay(); all[w]++; if (!d.report_id) none[w]++; }
  return new Set(all.flatMap((n, w) => (n >= 3 && none[w] / n > 0.8 && days.some((d) => d.report_id) ? [w] : [])));
}

export type LetterData = {
  number: string; title: string; clause?: string | null; facts?: string | null; aware?: string | null; notice?: string | null; days?: number | null; amount?: string | null; claimDue?: string | null; lost?: string | null;
  evidence?: { happened_on: string | null; label: string }[]; from?: string | null; to?: string | null;
  given_on?: string; given_by?: string; place?: string | null; instruction?: string; affects_cost?: boolean; affects_time?: boolean; silence_days?: number | null; silence_means?: Silence | null;
};
/** A first draft in the language of the contract. A person reads, corrects and sends it. */
export function letterText(p: Purpose, d: LetterData, lang: Lang): { subject: string; body: string } {
  const t = (en: string, v?: Record<string, string | number | null | undefined>) => tx(en, v, lang), out: string[] = [], add = (...x: (string | false | null | undefined)[]) => out.push(...(x.filter(Boolean) as string[]));
  const proof = () => { if (d.evidence?.length) add([t('Records kept at the time:'), ...d.evidence.map((e, i) => `${i + 1}. ${e.happened_on ? `${fmtDay(e.happened_on)} · ` : ''}${e.label}`)].join('\n')); };
  const ask = () => { if (d.days || d.amount) add([d.days ? t('Extra time requested: {n} days', { n: d.days }) : '', d.amount ? t('Extra payment requested: {a}', { a: d.amount }) : ''].filter(Boolean).join('\n')); };
  add(t('Dear Sir or Madam,'));
  if (p === 'confirm') {
    add(d.place ? t('On {date}, at {place}, {who} gave us this instruction by word of mouth:', { date: fmtDay(d.given_on), place: d.place, who: d.given_by }) : t('On {date} {who} gave us this instruction by word of mouth:', { date: fmtDay(d.given_on), who: d.given_by }), `“${d.instruction}”`, t('We hereby confirm it in writing.'));
    if (d.affects_cost || d.affects_time) add(d.affects_cost && d.affects_time ? t('It changes the cost and the duration of the work. We keep our rights to extra payment and extra time.') : d.affects_cost ? t('It changes the cost of the work. We keep our right to extra payment.') : t('It changes the duration of the work. We keep our right to extra time.'));
    if (d.silence_days) add(d.silence_means === 'withdrawn' ? t('If we do not receive your written answer within {n} days, the instruction counts as withdrawn under the contract and the work will not be done.', { n: d.silence_days }) : t('If we do not receive your written answer within {n} days, this letter counts as your written instruction under the contract.', { n: d.silence_days }));
    else add(t('Please confirm or correct it in writing.'));
  } else {
    const under = d.clause ? t('under clause {c} of the contract', { c: clauseNo(d.clause) }) : t('under the contract');
    if (p === 'notice') {
      add(t('We give notice of a claim for extra time and/or payment {under}.', { under }), t('Event: {title} ({no})', { title: d.title, no: d.number }), d.aware && t('We became aware of it on {date}.', { date: fmtDay(d.aware) }), d.facts,
        d.claimDue ? t('Our detailed claim with its supporting records will follow by {date}.', { date: fmtDay(d.claimDue) }) : t('Our detailed claim with its supporting records will follow.'));
      proof();
    } else {
      add(p === 'detail' ? t('We submit our detailed claim {under}.', { under }) : p === 'update' ? t('This is our monthly update of the claim {under}. The event still goes on.', { under }) : t('The event has ended. We submit our final claim {under}.', { under }),
        [t('Event: {title} ({no})', { title: d.title, no: d.number }), d.aware ? t('We became aware of it on {date}.', { date: fmtDay(d.aware) }) : '', d.notice ? t('We gave notice on {date}.', { date: fmtDay(d.notice) }) : ''].filter(Boolean).join('\n'), d.facts, d.lost);
      ask(); proof();
      add(t('Please give us your written answer within the time set by the contract.'));
    }
  }
  add(t('Yours faithfully,'));
  const subject = p === 'confirm' ? t('Written confirmation of the verbal instruction of {date} ({no})', { date: fmtDay(d.given_on), no: d.number }) : `${tx({ notice: 'Notice of claim', detail: 'Detailed claim', update: 'Monthly update', final: 'Final claim' }[p], undefined, lang)}: ${d.title} (${d.number})`;
  return { subject: subject.slice(0, 200), body: out.join('\n\n') };
}
