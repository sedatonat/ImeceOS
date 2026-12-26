'use client';
import { Select } from '@/components/ui';
import { tx } from '@/lib/tx';
import { useState, useTransition } from 'react';
import { X, Play } from 'lucide-react';
import Picker, { type Opt } from './Picker';
import StepEditor from './StepEditor';
import { startWf } from './wf-actions';

type Tpl = { id: string; name: string; note: string | null; outcome_rule: string; parallel_rule: string; on_reject: string; init_change_days: boolean; init_change_people: boolean; init_skip: boolean; reason_for_issue: string | null; review_set_id: string | null; final_cc: string[]; steps: any[] };
type Doc = { id: string; number: string; rev: string; title: string; status: string };

/** Start a workflow (Aconex "Start a Workflow" wizard): 1 Documents · 2 Template · 3 Steps, durations, participants · 4 Workflow transmittal. */
export default function WfStart({ docs: init, templates, options, sets, reasons, orgs, ctx }: {
  docs: Doc[]; templates: Tpl[]; options: Opt[]; sets: { id: string; name: string }[]; reasons: { code: string; label: string }[]; orgs: { id: string; label: string }[];
  ctx: { sd_item?: string; return_to?: string; template_id?: string; name?: string; parent_review?: string; parent_step?: string };
}) {
  const [docs, setDocs] = useState(init);
  const [tid, setTid] = useState(ctx.template_id ?? templates[0]?.id ?? '');
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const t = templates.find((x) => x.id === tid);
  const steps = (t?.steps ?? []).map((x: any, i: number) => ({ name: x.name, stage: x.stage ?? i + 1, days: x.days ?? 5, participants: x.participants ?? x.reviewers ?? [], cc: x.cc ?? [] }));
  const go = (fd: FormData) => start(async () => {
    try { await startWf(fd); } catch (e: any) { if (String(e?.digest ?? e?.message ?? '').startsWith('NEXT_REDIRECT')) throw e; setMsg(e?.message ?? String(e)); }
  });
  const H = ({ n, children }: { n: number; children: React.ReactNode }) => <p className="flex items-center gap-2 border-b border-border bg-surface-2/50 px-4 py-2 text-[14px] font-semibold"><span className="grid h-6 w-6 place-items-center rounded-full bg-ink text-[12px] text-canvas">{n}</span>{children}</p>;
  return (
    <form action={go} className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      {docs.map((d) => <input key={d.id} type="hidden" name="revs" value={d.id} />)}
      {ctx.sd_item && <input type="hidden" name="sd_item" value={ctx.sd_item} />}
      {ctx.parent_review && <><input type="hidden" name="parent_review" value={ctx.parent_review} /><input type="hidden" name="parent_step" value={ctx.parent_step} /></>}
      <input type="hidden" name="template_id" value={tid} />

      <section className="card overflow-hidden"><H n={1}>{tx('Check the documents')} ({docs.length})</H>
        <div className="overflow-x-auto"><table className="tbl min-w-[640px]">
          <thead><tr><th>{tx('Document no.')}</th><th>Rev</th><th>{tx('Title')}</th><th>{tx('Status')}</th><th /></tr></thead>
          <tbody>{docs.map((d) => <tr key={d.id}><td className="font-mono text-[12px]">{d.number}</td><td>{d.rev}</td><td>{d.title}</td><td className="text-[12px]">{d.status}</td><td><button type="button" aria-label={tx('Take out')} onClick={() => setDocs((x) => x.filter((y) => y.id !== d.id))} className="text-muted hover:text-danger"><X size={14} /></button></td></tr>)}</tbody>
        </table></div>
        {!docs.length && <p className="p-4 text-[13px] text-danger">{tx('No documents. Select documents in the register and choose “Send › Start workflow”.')}</p>}
      </section>

      <section className="card overflow-hidden"><H n={2}>{tx('Choose a template')}</H>
        <div className="grid gap-3 p-4 sm:grid-cols-2">
          <div><label htmlFor="w-t" className="label">{tx('Workflow template')}</label>
            <select id="w-t" value={tid} onChange={(e) => setTid(e.target.value)} className="input">{templates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}<option value="">{tx('No template (I will set up the steps myself)')}</option></select></div>
          {t?.note && <p className="self-end rounded-lg bg-surface-2 p-2 text-[12px] text-muted">{t.note}</p>}
          <div><label htmlFor="w-or" className="label">{tx('Workflow outcome is determined by')}</label>
            <select key={`or${tid}`} id="w-or" name="outcome_rule" defaultValue={t?.outcome_rule ?? 'final'} className="input"><option value="final">{tx('Final step outcome')}</option><option value="lowest">{tx('Lowest of all step outcomes')}</option></select></div>
          <div><label htmlFor="w-pr" className="label">{tx('Parallel steps complete')}</label>
            <select key={`pr${tid}`} id="w-pr" name="parallel_rule" defaultValue={t?.parallel_rule ?? 'all'} className="input"><option value="all">{tx('When all are done')}</option><option value="any">{tx('When one is done')}</option></select></div>
          <div><label htmlFor="w-rj" className="label">{tx('If rejected')}</label>
            <select key={`rj${tid}`} id="w-rj" name="on_reject" defaultValue={t?.on_reject ?? 'continue'} className="input"><option value="continue">{tx('Continue with the next step')}</option><option value="return">{tx('Return to initiator (workflow ends for that document)')}</option><option value="terminate">{tx('Terminate')}</option></select></div>
          <div><label htmlFor="w-rs" className="label">{tx('Review outcome set')}</label>
            <Select key={`rs${tid}`} id="w-rs" name="review_set_id" defaultValue={t?.review_set_id ?? ''} className="input"><option value="">{tx('Project default')}</option>{sets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></div>
        </div>
      </section>

      <section className="card overflow-hidden"><H n={3}>{tx('Steps, durations and participants')}</H>
        <div className="p-4">
          {t && (!t.init_change_days || !t.init_change_people) && <p className="mb-2 text-[12px] text-muted">{tx('Template restriction:')} {!t.init_change_days ? tx('durations cannot be changed') : ''}{!t.init_change_days && !t.init_change_people ? ' · ' : ''}{!t.init_change_people ? tx('participants cannot be changed') : ''}.</p>}
          <StepEditor key={tid} options={options} init={steps} lockDays={t ? !t.init_change_days : false} lockPeople={t ? !t.init_change_people : false} />
        </div>
      </section>

      <section className="card overflow-hidden"><H n={4}>{tx('Workflow transmittal')}</H>
        <div className="grid gap-3 p-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><label htmlFor="w-n" className="label">{tx('Workflow name')}</label><input id="w-n" name="name" defaultValue={ctx.name ?? (docs.length === 1 ? `${docs[0].number} rev ${docs[0].rev} · ${docs[0].title}` : '')} className="input" placeholder={tx('Blank = document no. and title')} /></div>
          <div className="sm:col-span-2"><label htmlFor="w-no" className="label">{tx('Note (to reviewers)')}</label><textarea id="w-no" name="note" rows={2} defaultValue={t?.note ?? ''} className="input" /></div>
          <div><label htmlFor="w-r" className="label">{tx('Reason for issue')}</label><Select key={`r${tid}`} id="w-r" name="reason" defaultValue={t?.reason_for_issue ?? 'IFR'} className="input">{reasons.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}</Select></div>
          <div><label htmlFor="w-ret" className="label">{tx('Company to receive the outcome by transmittal')}</label><Select id="w-ret" name="return_to" defaultValue={ctx.return_to ?? ''} className="input"><option value="">—</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</Select></div>
          <div className="sm:col-span-2"><Picker key={`fc${tid}`} name="final_cc" label={tx('Final transmittal · extra Cc recipients')} options={options} initial={t?.final_cc ?? []} placeholder={tx('People who also receive the outcome when the workflow ends')} /></div>
        </div>
      </section>

      <div className="sticky bottom-3 flex items-center gap-3 rounded-2xl border border-border bg-surface p-3 shadow-lg">
        <button disabled={busy || !docs.length} className="btn-gold"><Play size={15} />{tx('Start the workflow')}</button>
        {msg && <span className="text-[13px] text-danger">{msg}</span>}
      </div>
    </form>
  );
}
