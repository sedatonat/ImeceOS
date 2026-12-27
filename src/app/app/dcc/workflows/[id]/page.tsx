import { tx, L } from '@/lib/tx';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FileText, Play, Square, Download } from 'lucide-react';
import { companyNames, dccPage, pickerOptions } from '@/lib/dcc-server';
import { loadCfg, outcomeOf } from '@/lib/dcc-config';
import { loadEff } from '@/lib/perms';
import { displayName } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { DCC_BASE, DCC_MOD, STEP_ST, WF_ST, addDays, stepSt, today, daysLate } from '@/lib/dcc';
import { Tag, Ok } from '../../kit';
import SelectAll from '../../SelectAll';
import Picker from '../../Picker';
import { initiatorTool, addComment, respondComment } from '../../wf-actions';
import ActionButton from '@/components/ActionButton';

const TABS = L<[string, string][]>([['overview', 'General'], ['crs', 'Comment list (CRS)'], ['tools', 'Initiator tools']]);

/** Workflow (Aconex Workflow): step diagram, document × step table, outcomes, comment list, initiator tools. */
export default async function WorkflowView(props: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; ok?: string }> }) {
  const sp = await props.searchParams;
  const params = await props.params;
  const { supabase: s, user, profile, org } = await dccPage();
  const { data: w } = await s.from('dc_reviews').select('*, projects(job_no, name), dc_wf_templates(name), dc_orgs!dc_reviews_initiator_org_fkey(code, name), ret:dc_orgs!dc_reviews_return_to_org_fkey(code, name), init:profiles!dc_reviews_initiator_fkey(first_name, last_name, email)').eq('id', params.id).maybeSingle<any>();
  if (!w) notFound();
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : 'overview';
  const cfg = await loadCfg(s, w.project_id);
  const set = cfg.set(w.review_set_id);
  const [{ data: steps }, { data: ds }, { data: docs }, { data: comments }] = await Promise.all([
    s.from('dc_review_steps').select('id, seq, stage, name, days, status, due_date, reviewers, cc').eq('review_id', w.id).order('seq'),
    s.from('dc_wf_doc_steps').select('*').eq('review_id', w.id).order('revision_id').order('step_id').order('id'),
    s.from('dc_review_docs').select('revision_id, outcome, dc_revisions(id, rev, version, file_name, doc_status, dc_documents!dc_revisions_document_id_fkey(id, number, title))').eq('review_id', w.id),
    s.from('dc_review_comments').select('*, author:profiles!dc_review_comments_created_by_fkey(first_name, last_name, email), dc_revisions(rev, dc_documents!dc_revisions_document_id_fkey(number))').eq('review_id', w.id).order('created_at'),
  ]);
  const uids = Array.from(new Set((ds ?? []).flatMap((d: any) => d.assignees ?? []).concat((ds ?? []).map((d: any) => d.completed_by).filter(Boolean))));
  const [{ data: profs }, opts, firm, eff] = await Promise.all([
    uids.length ? s.from('profiles').select('id, first_name, last_name, email').in('id', uids) : Promise.resolve({ data: [] as any[] }),
    tab === 'tools' ? pickerOptions(s, w.project_id) : Promise.resolve([] as any[]),
    companyNames(s), loadEff(s, user.id, profile.role),
  ]);
  const pn = (u?: string | null) => { const x = (profs ?? []).find((p: any) => p.id === u); return x ? displayName(x) : '—'; };
  const stages = Array.from(new Set((steps ?? []).map((x: any) => x.stage ?? x.seq))).sort((a: any, b: any) => a - b);
  const cell = (rev: string, step: string) => (ds ?? []).find((d: any) => d.revision_id === rev && d.step_id === step);
  const t = today();
  const initiator = w.initiator_org === org.id || org.is_home;
  const myOpen = (ds ?? []).filter((d: any) => d.status === 'in_progress' && (d.assignees ?? []).includes(user.id));
  // Steps of a company with nobody on the system: our document control enters its answer.
  const outside = org.is_home && w.status === 'active' && eff.can(DCC_MOD.workflows, 'edit') ? (ds ?? []).filter((d: any) => d.status === 'in_progress' && !d.assignees?.length) : [];
  const overall = w.outcome ? outcomeOf(set, w.outcome) : null;
  // Open steps end on their due date (today, once that has passed); the stages after them follow with their own durations.
  const left = (ds ?? []).filter((d: any) => d.status === 'in_progress' || d.status === 'not_started');
  const est = left.length ? stages.reduce((end: string, sg) => {
    const of = (steps ?? []).filter((x: any) => (x.stage ?? x.seq) === sg), mine = left.filter((d: any) => of.some((x: any) => x.id === d.step_id));
    if (!mine.length) return end;
    const due = mine.filter((d: any) => d.status === 'in_progress').map((d: any) => d.date_due ?? t).sort().at(-1);
    return due ? (due > end ? due : end) : addDays(end, Math.max(...of.map((x: any) => x.days || 1)));
  }, t) : null;

  return (
    <div>
      <div className="antet bg-canvas border-b border-border px-4 py-3 sm:px-6">
        <p className="text-[12px] text-muted"><Link href={`${DCC_BASE}/workflows`} className="hover:text-ink">{tx('Workflows')}</Link> · {w.projects?.job_no} · {w.dc_wf_templates?.name ?? tx('no template')}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="tracking-[-0.01em] font-mono text-[18px] font-semibold">{w.number}</h1><span className="text-[18px]">· {w.title}</span>
          <Tag tone={WF_ST[w.status]?.tone}>{WF_ST[w.status]?.label}</Tag>
          {overall && <Tag tone={overall.color}>{tx('Outcome')}: {overall.code} · {overall.label}</Tag>}
        </div>
        <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">
          <span>{tx('Initiator')}: {w.init ? displayName(w.init) : ''} · {w.dc_orgs?.name}</span><span>{tx('Start')}: {fmtDate(w.started_at)}</span>
          <span>{tx('Original due date')}: {fmtDate(w.original_due ?? w.due_date)}</span>{w.status === 'active' && est && <span>{tx('Estimated finish')}: <b className={est > (w.original_due ?? w.due_date ?? est) ? 'text-danger' : ''}>{fmtDate(est)}</b></span>}
          {w.completed_at && <span>{tx('End')}: {fmtDate(w.completed_at)}</span>}
          <span>{tx('Outcome set by')}: {w.outcome_rule === 'lowest' ? tx('lowest step outcome') : tx('the last step\'s outcome')}</span><span>{tx('Rejection')}: {w.on_reject === 'return' ? tx('return to initiator') : w.on_reject === 'terminate' ? tx('terminate') : tx('continue')}</span>
          {w.ret && <span>{tx('Outcome goes to')}: {w.ret.name}</span>}
        </div>
        {(myOpen.length > 0 || outside.length > 0) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {Array.from(new Set(myOpen.map((d: any) => d.step_id))).map((sid) => (
              <Link key={sid as string} href={`${DCC_BASE}/workflows/${w.id}/review?step=${sid}`} className="btn-gold h-8 px-3 py-1 text-[13px]">{tx('Review now')} · {(steps ?? []).find((x: any) => x.id === sid)?.name} ({myOpen.filter((d: any) => d.step_id === sid).length})</Link>
            ))}
            {(steps ?? []).filter((x: any) => outside.some((d: any) => d.step_id === x.id)).map((x: any) => (
              <Link key={x.id} href={`${DCC_BASE}/workflows/${w.id}/review?step=${x.id}`} className="btn-ghost h-8 px-3 py-1 text-[13px]">{tx('Enter the answer of {company}', { company: firm(x.reviewers) })}</Link>
            ))}
          </div>
        )}
      </div>
      {sp.ok && <Ok>{sp.ok === 'basladi' ? tx('Workflow started; the participants of the first step have been notified.') : tx('Your decisions have been sent.')}</Ok>}
      <nav className="flex gap-1 border-b border-border px-4 sm:px-6">{TABS.filter(([k]) => k !== 'tools' || (initiator && w.status === 'active')).map(([k, l]) => <Link key={k} href={`?tab=${k}`} className={`border-b-2 px-3 py-2 text-[13px] ${k === tab ? 'border-gold font-semibold' : 'border-transparent text-muted hover:text-ink'}`}>{l}{k === 'crs' && (comments ?? []).length ? ` (${(comments ?? []).length})` : ''}</Link>)}</nav>

      <div className="space-y-4 p-4 sm:p-6">
        {tab === 'overview' && (
          <>
            {w.note && <p className="card p-3 text-[13px]"><b>{tx('Note')}:</b> {w.note}</p>}
            {/* Step diagram */}
            <div className="card overflow-x-auto p-4">
              <div className="flex min-w-max items-center gap-3">
                <Play size={18} className="text-muted" />
                {stages.map((st: any) => (
                  <div key={st} className="flex items-center gap-3">
                    <div className="flex flex-col gap-2">{(steps ?? []).filter((x: any) => (x.stage ?? x.seq) === st).map((x: any) => {
                      const mine = (ds ?? []).filter((d: any) => d.step_id === x.id);
                      const n = (k: string) => mine.filter((d: any) => stepSt(d) === k).length;
                      return (
                        <div key={x.id} className={`w-48 rounded-lg border px-3 py-2 text-[12px] ${x.status === 'active' ? 'border-warn/60 bg-warn/10' : x.status === 'done' ? 'border-ok/50 bg-ok/5' : 'border-border bg-surface-2/50'}`}>
                          <p className="font-semibold">{x.name} <span className="font-normal text-muted">({mine.length})</span></p>
                          <p className="text-muted">{tx('{n} days', { n: x.days })}{x.due_date ? ` · ${fmtDate(x.due_date)}` : ''}</p>
                          <p className="mt-0.5 flex flex-wrap gap-x-2">{n('in_progress') ? <span className="text-warn">{tx('{n} in review', { n: n('in_progress') })}</span> : null}{n('overdue') ? <span className="text-danger">{tx('{n} late', { n: n('overdue') })}</span> : null}{n('completed') ? <span className="text-ok">{tx('{n} done', { n: n('completed') })}</span> : null}{n('not_started') ? <span className="text-muted">{tx('{n} waiting', { n: n('not_started') })}</span> : null}</p>
                        </div>
                      );
                    })}</div>
                    <span className="text-muted">→</span>
                  </div>
                ))}
                <Square size={16} className="text-muted" />
              </div>
            </div>
            {/* Document × step */}
            <div className="card overflow-x-auto">
              <table className="tbl min-w-[900px]">
                <thead><tr><th>{tx('File')}</th><th>{tx('Document no.')}</th><th>Rev</th><th>{tx('Title')}</th>{(steps ?? []).map((x: any) => <th key={x.id}>{x.name}</th>)}<th>{tx('Outcome')}</th></tr></thead>
                <tbody>{(docs ?? []).map((d: any) => {
                  const r = d.dc_revisions; const oc = d.outcome ? outcomeOf(set, d.outcome) : null;
                  return (
                    <tr key={d.revision_id}>
                      <td>{r?.file_name ? <a href={`/api/dcc/file/${r.id}`} aria-label={tx('Download')}><FileText size={15} className="text-danger" /></a> : '—'}</td>
                      <td className="whitespace-nowrap font-mono text-[12px]"><Link href={`${DCC_BASE}/documents/${r?.dc_documents?.id}`} className="hover:text-gold">{r?.dc_documents?.number}</Link></td>
                      <td>{r?.rev}</td><td className="max-w-[240px] truncate text-[13px]">{r?.dc_documents?.title}</td>
                      {(steps ?? []).map((x: any) => {
                        const c = cell(d.revision_id, x.id);
                        if (!c) return <td key={x.id}>—</td>;
                        const st = STEP_ST[stepSt(c)]; const o = c.outcome ? outcomeOf(set, c.outcome) : null;
                        return (
                          <td key={x.id} className="text-[12px]" title={c.comment ?? ''}>
                            {o ? <Tag tone={o.color}>{o.code} · {o.label}</Tag> : <Tag tone={st.tone}>{st.label}</Tag>}
                            <div className="mt-0.5 text-muted">{c.status === 'completed' ? `${c.assignees?.length ? pn(c.completed_by) : tx('{company}, entered by {who}', { company: firm(x.reviewers), who: pn(c.completed_by) })} · ${fmtDate(c.completed_at)}` : c.status === 'in_progress' ? `${(c.assignees ?? []).map(pn).join(', ') || firm(x.reviewers)} · ${fmtDate(c.date_due)}` : ''}</div>
                            {c.comment && <div className="max-w-[200px] truncate italic">“{c.comment}”</div>}
                          </td>
                        );
                      })}
                      <td>{oc ? <Tag tone={oc.color}>{oc.code} · {oc.label}</Tag> : w.status === 'active' ? <span className="text-[12px] text-muted">{tx('in progress')}</span> : '—'}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            <p className="text-[12px] text-muted">{tx('Outcome set: {name} · {labels} (the bottom label counts as rejection).', { name: set?.name ?? '—', labels: (set?.labels ?? []).map((l) => `${l.code} ${l.label}`).join(' · ') })}</p>
          </>
        )}

        {tab === 'crs' && (
          <div className="space-y-3">
            <div className="flex justify-end"><a href={`/api/dcc/export?kind=crs&review=${w.id}`} className="btn-ghost h-8 py-1 text-[13px]"><Download size={14} />{tx('Comment list (Excel / CSV)')}</a></div>
            <div className="card overflow-x-auto"><table className="tbl min-w-[900px]">
              <thead><tr><th>#</th><th>{tx('Controlled document')}</th><th>{tx('Place in document')}</th><th>{tx('Comment')}</th><th>{tx('Severity')}</th><th>{tx('Written by')}</th><th>{tx('Response')}</th><th>{tx('Status')}</th></tr></thead>
              <tbody>{(comments ?? []).map((c: any, i: number) => (
                <tr key={c.id}>
                  <td>{i + 1}</td><td className="whitespace-nowrap text-[12px]">{c.dc_revisions?.dc_documents?.number} {c.dc_revisions?.rev}</td><td className="text-[12px]">{c.ref}</td>
                  <td className="max-w-[280px] whitespace-pre-wrap text-[13px]">{c.comment}</td><td><Tag tone={c.severity === 'major' ? 'danger' : c.severity === 'minor' ? 'warn' : 'muted'}>{c.severity === 'major' ? tx('Major comment') : c.severity === 'minor' ? tx('Minor comment') : tx('Information')}</Tag></td>
                  <td className="text-[12px]">{c.author ? displayName(c.author) : ''}<div className="text-muted">{fmtDateTime(c.created_at)}</div></td>
                  <td className="max-w-[260px] text-[13px]">{c.response ?? (c.status !== 'closed' && <form action={respondComment} className="flex gap-1"><input type="hidden" name="comment_id" value={c.id} /><label htmlFor={`rp-${c.id}`} className="sr-only">{tx('Response')}</label><input id={`rp-${c.id}`} name="response" className="input h-8 py-1" placeholder={tx('Response')} /><button className="btn-ghost h-8 px-2 py-1 text-[12px]">{tx('Post response')}</button></form>)}</td>
                  <td>{c.status === 'closed' ? <Tag tone="ok">{tx('Comment closed')}</Tag> : <form action={respondComment}><input type="hidden" name="comment_id" value={c.id} /><input type="hidden" name="close" value="1" /><button className="text-[12px] text-gold">{c.status === 'responded' ? tx('Responded · close') : tx('Close')}</button></form>}</td>
                </tr>
              ))}</tbody>
            </table>{!(comments ?? []).length && <p className="py-8 text-center text-[13px] text-muted">{tx('No comments.')}</p>}</div>
            <form action={addComment} className="card grid gap-2 p-4 sm:grid-cols-[200px_120px_1fr_120px_auto]">
              <input type="hidden" name="review_id" value={w.id} />
              <select aria-label={tx('Controlled document')} name="revision_id" className="input h-9 py-1">{(docs ?? []).map((d: any) => <option key={d.revision_id} value={d.revision_id}>{d.dc_revisions?.dc_documents?.number} rev {d.dc_revisions?.rev}</option>)}</select>
              <input aria-label={tx('Place in document')} name="ref" placeholder={tx('Page / sheet')} className="input h-9 py-1" />
              <input aria-label={tx('Comment')} name="comment" required placeholder={tx('Comment')} className="input h-9 py-1" />
              <select aria-label={tx('Severity')} name="severity" defaultValue="minor" className="input h-9 py-1"><option value="major">{tx('Major comment')}</option><option value="minor">{tx('Minor comment')}</option><option value="info">{tx('Information')}</option></select>
              <button className="btn-gold h-9 py-1">{tx('Add')}</button>
            </form>
          </div>
        )}

        {tab === 'tools' && initiator && w.status === 'active' && (
          <form className="space-y-3">
            <input type="hidden" name="review_id" value={w.id} />
            <div className="card overflow-x-auto">
              <div className="flex items-center gap-2 border-b border-border px-3 py-2"><SelectAll name="sel" /><span className="text-[12px] text-muted">{tx('Select open document-step rows')}</span></div>
              <table className="tbl min-w-[800px]">
                <thead><tr><th className="w-8" /><th>{tx('Controlled document')}</th><th>{tx('Step')}</th><th>{tx('Assigned to')}</th><th>{tx('Status')}</th><th>{tx('Due by')}</th></tr></thead>
                <tbody>{(ds ?? []).filter((d: any) => d.status === 'in_progress' || d.status === 'not_started').map((d: any) => {
                  const doc: any = (docs ?? []).find((x: any) => x.revision_id === d.revision_id)?.dc_revisions; const st = STEP_ST[stepSt(d)];
                  return (
                    <tr key={d.id}><td><input type="checkbox" name="sel" value={d.id} aria-label={tx('Select')} /></td><td className="font-mono text-[12px]">{doc?.dc_documents?.number} · {doc?.rev}</td>
                      <td className="text-[13px]">{(steps ?? []).find((x: any) => x.id === d.step_id)?.name}</td><td className="text-[12px]">{(d.assignees ?? []).map(pn).join(', ') || firm((steps ?? []).find((x: any) => x.id === d.step_id)?.reviewers)}</td>
                      <td><Tag tone={st.tone}>{st.label}</Tag></td><td className={`text-[13px] ${d.date_due && d.date_due < t && d.status === 'in_progress' ? 'text-danger' : ''}`}>{fmtDate(d.date_due)}{d.date_due && d.date_due < t && d.status === 'in_progress' ? ` · ${tx('{n} days', { n: daysLate(d.date_due) })}` : ''}</td></tr>
                  );
                })}</tbody>
              </table>
            </div>
            <div className="card grid gap-3 p-4 md:grid-cols-[1fr_auto]">
              <Picker name="to" options={opts as any} placeholder={tx('Person / team to reassign to (selected rows)')} />
              <ActionButton formAction={initiatorTool} name="op" value="reassign" className="btn-ghost">{tx('Reassign')}</ActionButton>
            </div>
            <div className="flex flex-wrap gap-2">
              <ActionButton formAction={initiatorTool} name="op" value="skip" className="btn-ghost">{tx('Skip selected steps')}</ActionButton>
              <ActionButton formAction={initiatorTool} name="op" value="terminate_doc" className="btn-ghost">{tx('Remove selected documents from workflow')}</ActionButton>
            </div>
            <div className="card flex flex-wrap items-end gap-2 border-danger/40 p-4">
              <div className="min-w-[280px] flex-1"><label htmlFor="t-r" className="label">{tx('Reason for termination')}</label><input id="t-r" name="reason" className="input" /></div>
              <ActionButton formAction={initiatorTool} name="op" value="terminate" className="btn-danger">{tx('Terminate workflow')}</ActionButton>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
