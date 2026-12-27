import { loadEff } from '@/lib/perms';
import { canWrite } from '@/lib/rights';
import { DCC_MOD } from '@/lib/dcc';
import { May } from '@/components/ui';
import { Select } from '@/components/ui';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { dccPage, pickerOptions, curProject } from '@/lib/dcc-server';
import { loadCfg } from '@/lib/dcc-config';
import { fmtDate } from '@/lib/format';
import { DCC_BASE } from '@/lib/dcc';
import { DHead, Tag, Btn, Ok } from '../../kit';
import Picker from '../../Picker';
import StepEditor from '../../StepEditor';
import { saveTemplate, templateOp } from '../../wf-actions';
import DeleteButton from '@/components/DeleteButton';

/** Workflow templates (Aconex Workflow Templates): name, note, outcome rule, initiator options, transmittal settings, step completion rules, final transmittal, steps. Draft → Active. */
export default async function Templates(props: { searchParams: Promise<{ id?: string; new?: string; ok?: string }> }) {
  const sp = await props.searchParams;
  const { supabase: s, org, user, profile } = await dccPage();
  const write = (await loadEff(s, user.id, profile.role)).can(DCC_MOD.settings, 'edit') && (await canWrite(s, ['dc_wf_templates']))('dc_wf_templates');
  const p = await curProject();
  const [{ data: list }, cfg, opts, { data: pj }] = await Promise.all([
    s.from('dc_wf_templates').select('id, name, status, steps, outcome_rule, on_reject, project_id, created_at, projects(job_no)').order('status').order('name'),
    loadCfg(s, p || null), pickerOptions(s, p || null), s.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
  ]);
  const edit = sp.new ? ({} as any) : sp.id ? (await s.from('dc_wf_templates').select('*').eq('id', sp.id).maybeSingle()).data : null;
  const steps = ((edit?.steps ?? []) as any[]).map((x, i) => ({ name: x.name, stage: x.stage ?? i + 1, days: x.days ?? 5, participants: x.participants ?? x.reviewers ?? [], cc: x.cc ?? [] }));
  return (
    <May write={write}>
    <div>
      <DHead title={tx('Workflow template list')} sub={tx('{org} · every project works with at least one template; a workflow is started with an active template', { org: org.name })} right={write && <Btn href="?new=1" gold>{tx('New template')}</Btn>} />
      {sp.ok && <Ok>{sp.ok === 'etkin' ? tx('Template active: it can be selected when starting a workflow.') : tx('Template saved as draft.')}</Ok>}
      <div className="grid grid-cols-1 gap-4 p-4 sm:p-6 xl:grid-cols-[380px_minmax(0,1fr)]">
        <div className="card h-fit overflow-hidden">
          <table className="tbl">
            <thead><tr><th>{tx('Template')}</th><th>{tx('Step')}</th><th>{tx('Status')}</th><th /></tr></thead>
            <tbody>{(list ?? []).map((t: any) => (
              <tr key={t.id} className={t.id === sp.id ? 'bg-gold/5' : ''}>
                <td><Link href={`?id=${t.id}`} className="text-gold">{t.name}</Link><div className="text-[11px] text-muted">{t.projects?.job_no ?? tx('all projects')} · {t.outcome_rule === 'lowest' ? tx('lowest outcome') : tx('last step outcome')}</div></td>
                <td>{(t.steps ?? []).length}</td>
                <td><Tag tone={t.status === 'active' ? 'ok' : 'muted'}>{t.status === 'active' ? tx('Active template') : tx('Draft')}</Tag></td>
                <td><form action={templateOp} className="flex gap-2 text-[12px]"><input type="hidden" name="id" value={t.id} />
                  <button name="op" value="copy" className="text-muted hover:text-ink">{tx('Copy')}</button>
                  {t.status === 'active' ? <button name="op" value="draft" className="text-muted hover:text-ink">{tx('Set to draft')}</button> : <DeleteButton what={t.name} className="text-muted hover:text-danger" name="op" value="delete" whole>{tx('Delete')}</DeleteButton>}</form></td>
              </tr>
            ))}</tbody>
          </table>
          {!(list ?? []).length && <p className="p-4 text-[13px] text-muted">{tx('No templates. Start with “New template”.')}</p>}
        </div>

        {edit ? (
          <form action={saveTemplate} className="space-y-4">
            {edit.id && <input type="hidden" name="id" value={edit.id} />}
            <input type="hidden" name="status" value={edit.status ?? 'draft'} />
            <section className="card grid gap-3 p-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><label htmlFor="t-n" className="label">{tx('Template name *')}</label><input id="t-n" name="name" required defaultValue={edit.name} className="input" placeholder={tx('e.g. Fire protection shop drawings')} /></div>
              <div className="sm:col-span-2"><label htmlFor="t-no" className="label">{tx('Workflow note (shown to reviewers)')}</label><textarea id="t-no" name="note" rows={2} defaultValue={edit.note ?? ''} className="input" /></div>
              <div><label htmlFor="t-p" className="label">{tx('Project')}</label><Select id="t-p" name="project_id" defaultValue={edit.project_id ?? ''} className="input"><option value="">{tx('All projects')}</option>{(pj ?? []).map((x) => <option key={x.id} value={x.id}>{x.job_no} · {x.name}</option>)}</Select></div>
              <div><label htmlFor="t-or" className="label">{tx('Workflow outcome is set by')}</label><select id="t-or" name="outcome_rule" defaultValue={edit.outcome_rule ?? 'final'} className="input"><option value="final">{tx('The last step\'s outcome')}</option><option value="lowest">{tx('Lowest step outcome (any rejection ends the process)')}</option></select></div>
              <fieldset className="sm:col-span-2"><legend className="label">{tx('Initiator options')}</legend>
                <div className="flex flex-wrap gap-4 text-[13px]">
                  <label className="flex items-center gap-1.5"><input type="checkbox" name="init_change_days" defaultChecked={edit.init_change_days ?? true} />{tx('May change step durations')}</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" name="init_change_people" defaultChecked={edit.init_change_people ?? true} />{tx('May change participants')}</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" name="init_skip" defaultChecked={edit.init_skip ?? true} />{tx('May skip steps')}</label>
                </div></fieldset>
              <div><label htmlFor="t-r" className="label">{tx('Transmittal setting · reason for issue')}</label><Select id="t-r" name="reason" defaultValue={edit.reason_for_issue ?? 'IFR'} className="input">{cfg.list('reason_for_issue').map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}</Select></div>
              <div><label htmlFor="t-s" className="label">{tx('Review outcome set')}</label><Select id="t-s" name="review_set_id" defaultValue={edit.review_set_id ?? ''} className="input"><option value="">{tx('Project default')}</option>{cfg.sets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></div>
              <div><label htmlFor="t-pr" className="label">{tx('Default rule · parallel steps complete')}</label><select id="t-pr" name="parallel_rule" defaultValue={edit.parallel_rule ?? 'all'} className="input"><option value="all">{tx('When all finish')}</option><option value="any">{tx('When one finishes')}</option></select></div>
              <div><label htmlFor="t-rj" className="label">{tx('Default rule · if rejected')}</label><select id="t-rj" name="on_reject" defaultValue={edit.on_reject ?? 'continue'} className="input"><option value="continue">{tx('Continue with the next step')}</option><option value="return">{tx('Return to initiator')}</option><option value="terminate">{tx('Terminate')}</option></select></div>
              <div className="sm:col-span-2"><Picker name="final_cc" label={tx('Final transmittal · extra Cc recipients')} options={opts} initial={edit.final_cc ?? []} /></div>
            </section>
            <section className="card p-4"><p className="mb-3 font-semibold">{tx('Steps')}</p><StepEditor key={edit.id ?? 'new'} options={opts} init={steps} /></section>
            <div className="flex gap-2"><button name="intent" value="draft" className="btn-ghost">{tx('Save draft')}</button><button name="intent" value="activate" className="btn-gold">{tx('Save and activate')}</button>
              {edit.created_at && <span className="self-center text-[12px] text-muted">{tx('Created {date}. A change to an active template does not alter running workflows.', { date: fmtDate(edit.created_at) })}</span>}</div>
          </form>
        ) : <div className="card p-6 text-[13px] text-muted">{tx('Select a template on the left to edit it, or create a new template.')}</div>}
      </div>
    </div>
    </May>
  );
}
