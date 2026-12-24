'use client';
import { tx } from '@/lib/tx';
import { addDays, today } from '@/lib/dcc';
import { fmtDate } from '@/lib/format';
import { useState } from 'react';
import { Plus, X, Play, Square } from 'lucide-react';
import Picker, { type Opt } from './Picker';

export type EStep = { key: string; name: string; stage: number; days: number; participants: string[]; cc: string[] };

/** Workflow steps (Aconex template / start screen): stage, name, duration, participants, Cc. Steps in the same stage run in parallel.
 *  Below, as in Aconex, the duration / due date strip and the flow chart. Form fields: steps_n, s{i}_name, s{i}_stage, s{i}_days, s{i}_who, s{i}_cc. */
export default function StepEditor({ options, init, lockPeople, lockDays }: { options: Opt[]; init: Omit<EStep, 'key'>[]; lockPeople?: boolean; lockDays?: boolean }) {
  const [steps, setSteps] = useState<EStep[]>(() => (init.length ? init : [{ name: tx('Discipline review'), stage: 1, days: 5, participants: [], cc: [] }]).map((x, i) => ({ ...x, key: `t${i}` }))); // not random: the server draws the same page
  const set = (k: string, p: Partial<EStep>) => setSteps((s) => s.map((x) => (x.key === k ? { ...x, ...p } : x)));
  const stages = Array.from(new Set(steps.map((x) => x.stage))).sort((a, b) => a - b);
  let acc = 0;
  const timeline = stages.map((st) => { const d = Math.max(...steps.filter((x) => x.stage === st).map((x) => x.days || 0)); acc += d; return { st, d, due: fmtDate(addDays(today(), acc)) }; });
  return (
    <div className="space-y-3">
      <input type="hidden" name="steps_n" value={steps.length} />
      {steps.map((x, i) => (
        <div key={x.key} className="grid gap-2 rounded-xl border border-border p-3 md:grid-cols-[70px_1fr_90px_auto]">
          <input type="hidden" name={`s${i + 1}_name`} value={x.name} />
          <input type="hidden" name={`s${i + 1}_stage`} value={x.stage} />
          <input type="hidden" name={`s${i + 1}_days`} value={x.days} />
          <div><label htmlFor={`st-${x.key}`} className="label">{tx('Stage')}</label><input id={`st-${x.key}`} type="number" min={1} max={20} value={x.stage} disabled={lockPeople && lockDays} onChange={(e) => set(x.key, { stage: Number(e.target.value) || 1 })} className="input h-9 py-1" /></div>
          <div><label htmlFor={`nm-${x.key}`} className="label">{tx('Step name')}</label><input id={`nm-${x.key}`} value={x.name} onChange={(e) => set(x.key, { name: e.target.value })} className="input h-9 py-1" placeholder={tx('e.g. Consultant review')} /></div>
          <div><label htmlFor={`dy-${x.key}`} className="label">{tx('Duration (days)')}</label><input id={`dy-${x.key}`} type="number" min={1} max={120} value={x.days} disabled={lockDays} onChange={(e) => set(x.key, { days: Number(e.target.value) || 1 })} className="input h-9 py-1" /></div>
          <div className="flex items-end">{steps.length > 1 && !lockPeople && <button type="button" aria-label={tx('Delete step')} onClick={() => setSteps((s) => s.filter((y) => y.key !== x.key))} className="h-9 px-2 text-muted hover:text-danger"><X size={16} /></button>}</div>
          <div className="md:col-span-4 grid gap-2 md:grid-cols-2">
            {lockPeople ? (
              <>{x.participants.map((v) => <input key={v} type="hidden" name={`s${i + 1}_who`} value={v} />)}<p className="text-[13px] text-muted">{tx('Participants from the template:')} {x.participants.map((v) => options.find((o) => o.v === v)?.label ?? v).join(', ')}</p></>
            ) : <Picker name={`s${i + 1}_who`} options={options} initial={x.participants} onChange={(v) => set(x.key, { participants: v })} placeholder={tx('Participants (person, team or company)')} />}
            <Picker name={`s${i + 1}_cc`} options={options} initial={x.cc} onChange={(v) => set(x.key, { cc: v })} placeholder={tx('Cc — receives the workflow transmittal')} />
          </div>
        </div>
      ))}
      {!lockPeople && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setSteps((s) => [...s, { key: crypto.randomUUID(), name: '', stage: (stages.at(-1) ?? 0) + 1, days: 3, participants: [], cc: [] }])} className="btn-ghost h-8 py-1 text-[13px]"><Plus size={14} />{tx('Add sequential step')}</button>
          <button type="button" onClick={() => setSteps((s) => [...s, { key: crypto.randomUUID(), name: '', stage: stages.at(-1) ?? 1, days: 3, participants: [], cc: [] }])} className="btn-ghost h-8 py-1 text-[13px]"><Plus size={14} />{tx('Add parallel step to last stage')}</button>
        </div>
      )}
      {/* Duration / due date strip and flow chart (Aconex) */}
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[520px] text-[12px]">
          <tbody>
            <tr className="bg-surface-2/60"><td className="w-24 px-3 py-1 font-semibold">{tx('Duration')}</td>{timeline.map((t) => <td key={t.st} className="px-3 py-1">{tx('{n} days', { n: t.d })}</td>)}<td className="px-3 py-1 font-semibold">{tx('Total: {n} days', { n: acc })}</td></tr>
            <tr className="bg-surface-2/30"><td className="px-3 py-1 font-semibold">{tx('Due by')}</td>{timeline.map((t) => <td key={t.st} className="px-3 py-1">{t.due}</td>)}<td className="px-3 py-1">{tx('Estimated finish:')} {fmtDate(addDays(today(), acc))}</td></tr>
            <tr>
              <td className="px-3 py-4 text-center"><Play size={18} className="mx-auto text-muted" /></td>
              {timeline.map((t) => (
                <td key={t.st} className="px-2 py-4 align-middle">
                  <div className="flex flex-col gap-1.5">{steps.filter((x) => x.stage === t.st).map((x) => <div key={x.key} className="rounded-md border border-accent/40 bg-accent/10 px-2 py-1.5 text-[12px] font-medium">{x.name || tx('Unnamed step')}<div className="text-[10px] font-normal text-muted">{tx('{n} participants', { n: x.participants.length })}</div></div>)}</div>
                </td>
              ))}
              <td className="px-3 py-4"><Square size={16} className="text-muted" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
