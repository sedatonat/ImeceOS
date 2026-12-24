'use client';
import { useState } from 'react';
import { QUESTIONS, scoreOf } from '@/lib/tender';
import { tx } from '@/lib/tx';
import { scoreTender } from '../actions';

const ADVICE = { go: () => tx('Looks like a good job for us'), talk: () => tx('Talk about it before deciding'), no_go: () => tx('Looks like a job to leave') };
const TONE = { go: 'text-ok', talk: 'text-warn', no_go: 'text-danger' };

/** Eight questions with five steps; the score moves while answering. */
export default function Score({ id, scores, note, decision, canScore, canDecide }: { id: string; scores: Record<string, number>; note: string | null; decision: string; canScore: boolean; canDecide: boolean }) {
  const [v, setV] = useState<Record<string, number>>(scores ?? {}), s = scoreOf(v), off = !canScore && !canDecide;
  return (
    <form action={scoreTender} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-x-8 gap-y-3 lg:grid-cols-2">
        {QUESTIONS.map((q) => (
          <fieldset key={q.k} disabled={off} className="min-w-0"><legend className="text-[13px] font-medium">{q.q}{q.w === 3 && <span className="ms-1.5 text-[11px] font-normal text-muted">{tx('counts most')}</span>}</legend>
            <div className="mt-1.5 grid grid-cols-5 gap-1">{[1, 2, 3, 4, 5].map((x) => (
              <label key={x} className={`flex h-9 cursor-pointer items-center justify-center rounded-md border text-[13px] tabular-nums transition ${v[q.k] === x ? (x <= 2 ? 'border-danger bg-danger/15 font-semibold' : x === 3 ? 'border-warn bg-warn/15 font-semibold' : 'border-ok bg-ok/15 font-semibold') : 'border-border hover:border-gold'}`}>
                <input type="radio" name={`s_${q.k}`} value={x} checked={v[q.k] === x} onChange={() => setV({ ...v, [q.k]: x })} className="sr-only" />{x}</label>))}</div>
            <p className="mt-1 flex justify-between gap-3 text-[11px] text-muted"><span>{q.low}</span><span className="text-end">{q.high}</span></p>
          </fieldset>))}
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border pt-4">
        <p className="text-[34px] font-semibold leading-none tabular-nums">{s.value ?? '—'}<span className="ms-1 text-[13px] font-normal text-muted">/ 100</span></p>
        <p className="min-w-[200px] flex-1 text-[13px]">{s.advice ? <span className={`font-semibold ${TONE[s.advice]}`}>{ADVICE[s.advice]()}</span> : <span className="text-muted">{tx('Answer at least six questions for a suggestion')}</span>}
          {!!s.weak.length && <span className="block text-[12px] text-muted">{tx('The weakest: {x}', { x: QUESTIONS.filter((q) => s.weak.includes(q.k)).map((q) => q.low).join(' · ') })}</span>}</p>
      </div>
      {!off && <>
        <input name="decision_note" maxLength={1000} defaultValue={note ?? ''} className="input" placeholder={tx('Why, in one sentence')} aria-label={tx('Why, in one sentence')} />
        <div className="flex flex-wrap gap-2">
          {canDecide && decision !== 'go' && <button name="decision" value="go" className="btn-gold">{tx('We bid')}</button>}
          {canDecide && decision !== 'no_go' && <button name="decision" value="no_go" className="btn-ghost">{tx('We do not bid')}</button>}
          {canDecide && decision === 'no_go' && <button name="decision" value="open" className="btn-ghost">{tx('Open the decision again')}</button>}
          <button className="btn-ghost">{tx('Only save the answers')}</button>
        </div>
        {!canDecide && <p className="text-[12px] text-muted">{tx('The decision itself is taken by the people who have the right to decide on tenders.')}</p>}
      </>}
    </form>
  );
}
