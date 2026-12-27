import { tx } from '@/lib/tx';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FileText, ArrowLeft, Send } from 'lucide-react';
import { companyNames, dccPage, pickerOptions } from '@/lib/dcc-server';
import { loadCfg, outcomeOf } from '@/lib/dcc-config';
import { fmtDate } from '@/lib/format';
import { DCC_BASE, today, daysLate } from '@/lib/dcc';
import { Tag } from '../../../kit';
import SelectAll from '../../../SelectAll';
import Picker from '../../../Picker';
import { submitReview, delegate, addComment } from '../../../wf-actions';

/** Document review · list view (Aconex "Document Review (List Mode) - WF-000068 : Step"): outcome and comment for each document; submit the selected ones. */
export default async function ReviewList(props: { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string; tab?: string }> }) {
  const sp = await props.searchParams;
  const params = await props.params;
  const { supabase: s, user, org } = await dccPage();
  const { data: w } = await s.from('dc_reviews').select('id, number, title, note, project_id, review_set_id, status, outcome_rule').eq('id', params.id).maybeSingle();
  if (!w) notFound();
  const { data: step } = sp.step ? await s.from('dc_review_steps').select('id, name, seq, days, reviewers').eq('id', sp.step).maybeSingle() : { data: null };
  const open = () => {
    const q = s.from('dc_wf_doc_steps').select('id, revision_id, status, outcome, comment, date_due, assignees, sub_review_id, dc_revisions(id, rev, version, file_name, doc_status, dc_documents!dc_revisions_document_id_fkey(id, number, title))').eq('review_id', w.id).eq('status', 'in_progress');
    return step ? q.eq('step_id', step.id) : q;
  };
  const [{ data: mine }, cfg, opts, { count: ncom }] = await Promise.all([
    open().contains('assignees', [user.id]), loadCfg(s, w.project_id), pickerOptions(s, w.project_id),
    s.from('dc_review_comments').select('id', { count: 'exact', head: true }).eq('review_id', w.id),
  ]);
  // A company with nobody on the system answers by letter or e-mail: our document control enters what it wrote.
  const outside = !mine?.length && step && org.is_home ? (await companyNames(s))(step.reviewers as string[]) : '';
  const rows = outside ? (await open().eq('assignees', '{}')).data : mine;
  const set = cfg.set(w.review_set_id);
  const labels = set?.labels ?? [];
  const t = today();
  const tab = sp.tab === 'crs' ? 'crs' : 'docs';

  return (
    <form>
      <input type="hidden" name="review_id" value={w.id} />
      <div className="sticky top-10 z-20 flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-3 sm:px-6">
        <Link href={`${DCC_BASE}/workflows/${w.id}`} aria-label={tx('Back')} className="rounded-lg border border-border p-1.5 text-muted hover:text-ink"><ArrowLeft size={15} /></Link>
        <h1 className="text-[18px] font-semibold">{tx('Document review (list)')} · <span className="font-mono">{w.number}</span> : {step?.name ?? tx('all steps')}</h1>
        <span className="text-[12px] text-muted">{outside ? tx('Answer of {company}: enter what they wrote about {n} documents', { company: outside, n: (rows ?? []).length }) : tx('{number}: {n} documents assigned to you', { number: w.number, n: (rows ?? []).length })}</span>
        <button formAction={submitReview} disabled={!(rows ?? []).length} className="ml-auto flex h-9 items-center gap-1.5 rounded-md bg-ink px-5 text-[13px] font-semibold text-canvas disabled:opacity-40"><Send size={14} />{tx('Submit selected')}</button>
      </div>
      <nav className="flex gap-1 border-b border-border px-4 sm:px-6">
        <Link href={`?step=${sp.step ?? ''}`} className={`border-b-2 px-3 py-2 text-[13px] ${tab === 'docs' ? 'border-gold font-semibold' : 'border-transparent text-muted'}`}>{tx('Documents to be reviewed')} ({(rows ?? []).length})</Link>
        <Link href={`?step=${sp.step ?? ''}&tab=crs`} className={`border-b-2 px-3 py-2 text-[13px] ${tab === 'crs' ? 'border-gold font-semibold' : 'border-transparent text-muted'}`}>{tx('Add to comment list')} ({ncom ?? 0})</Link>
      </nav>
      <div className="space-y-3 p-4 sm:p-6">
        {w.note && <p className="rounded-lg bg-surface-2 px-3 py-2 text-[13px]"><b>{tx('Initiator\'s note')}:</b> {w.note}</p>}
        {tab === 'docs' && (
          <>
            <div className="card flex flex-wrap items-end gap-3 p-3 text-[13px]">
              <SelectAll name="sel" />
              <div><label htmlFor="b-o" className="block text-[11px] text-muted">{tx('Bulk review · outcome')}</label>
                <select id="b-o" name="bulk_outcome" defaultValue="" className="input h-8 w-56 py-1"><option value="">{tx('— row selection applies —')}</option>{labels.map((l) => <option key={l.code} value={l.code}>{l.code} · {l.label}</option>)}</select></div>
              <div className="min-w-[200px] flex-1"><label htmlFor="b-c" className="text-[11px] text-muted">{tx('Bulk comment')}</label><input id="b-c" name="bulk_comment" className="input h-8 py-1" /></div>
              {!outside && <>
                <div className="min-w-[240px]"><Picker name="to" options={opts.filter((o: any) => o.v.startsWith('u:'))} single placeholder={tx('Person to delegate to')} /></div>
                <button formAction={delegate} className="btn-ghost h-8 py-1">{tx('Delegate selected')}</button>
              </>}
            </div>
            <div className="card overflow-x-auto">
              <table className="tbl min-w-[1100px]">
                <thead><tr><th className="w-8" /><th>{tx('File')}</th><th>{tx('Document no.')}</th><th>{tx('Title')}</th><th>Rev</th><th>{tx('Sub-workflow')}</th><th>{tx('Review outcome')} <span className="text-danger">*</span></th><th>{tx('Comment')}</th><th>{tx('Due by')}</th></tr></thead>
                <tbody>{(rows ?? []).map((r: any) => {
                  const d = r.dc_revisions; const late = r.date_due && r.date_due < t;
                  return (
                    <tr key={r.id}>
                      <td><input type="checkbox" name="sel" value={r.id} aria-label={tx('Select {name}', { name: d?.dc_documents?.number })} /></td>
                      <td>{d?.file_name ? <a href={`/api/dcc/file/${d.id}`} target="_blank" aria-label={tx('Open file')}><FileText size={16} className="text-danger" /></a> : '—'}</td>
                      <td className="whitespace-nowrap font-mono text-[12px]"><Link href={`${DCC_BASE}/documents/${d?.dc_documents?.id}`} className="text-gold">{d?.dc_documents?.number}</Link></td>
                      <td className="max-w-[240px] text-[13px]">{d?.dc_documents?.title}<div className="text-[11px] text-muted">{cfg.lbl('doc_status', d?.doc_status)}</div></td>
                      <td>{d?.rev}</td>
                      <td className="text-[12px]">{r.sub_review_id ? <Link href={`${DCC_BASE}/workflows/${r.sub_review_id}`} className="text-gold">{tx('sub-workflow')}</Link> : <Link href={`${DCC_BASE}/workflows/new?parent=${w.id}&step=${r.id}&revs=${d?.id}`} className="text-muted hover:text-gold">{tx('start')}</Link>}{r.sub_review_id && r.comment && <div className="text-muted">{r.comment}</div>}</td>
                      <td><select name={`o_${r.id}`} defaultValue="" aria-label={tx('Review outcome')} className="input h-8 w-52 py-1"><option value="">{tx('— select —')}</option>{labels.map((l) => <option key={l.code} value={l.code}>{l.code} · {l.label}</option>)}</select></td>
                      <td><input name={`c_${r.id}`} aria-label={tx('Comment')} className="input h-8 w-64 py-1" placeholder={labels.length && labels[labels.length - 1] ? tx('Why, if {label}?', { label: labels[labels.length - 1].label }) : ''} /></td>
                      <td className={`whitespace-nowrap text-[13px] ${late ? 'font-semibold text-danger' : ''}`}>{fmtDate(r.date_due)}{late && <div className="text-[11px]">{tx('{n} days late', { n: daysLate(r.date_due) })}</div>}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
              {!(rows ?? []).length && <p className="py-12 text-center text-sm text-muted">{tx('No open documents assigned to you at this step.')} <Link href={`${DCC_BASE}/workflows/${w.id}`} className="text-gold">{tx('Back to workflow')}</Link></p>}
            </div>
            <div className="flex flex-wrap gap-2 text-[12px] text-muted">{labels.map((l, i) => <span key={l.code}>{i ? '· ' : ''}<Tag tone={l.color}>{l.code}</Tag> {l.label}{i === labels.length - 1 ? ` (${tx('rejection')})` : ''}</span>)}</div>
          </>
        )}
      </div>
      {tab === 'crs' && (
        <div className="px-4 pb-6 sm:px-6">
          <div className="card grid gap-2 p-4 sm:grid-cols-[220px_120px_1fr_120px_auto]">
            <select aria-label={tx('Controlled document')} name="revision_id" className="input h-9 py-1">{(rows ?? []).map((r: any) => <option key={r.id} value={r.revision_id}>{r.dc_revisions?.dc_documents?.number} rev {r.dc_revisions?.rev}</option>)}</select>
            <input aria-label={tx('Place in document')} name="ref" placeholder={tx('Page / sheet / clause')} className="input h-9 py-1" />
            <input aria-label={tx('Comment')} name="comment" placeholder={tx('Comment')} className="input h-9 py-1" />
            <select aria-label={tx('Severity')} name="severity" defaultValue="minor" className="input h-9 py-1"><option value="major">{tx('Major comment')}</option><option value="minor">{tx('Minor comment')}</option><option value="info">{tx('Information')}</option></select>
            <button formAction={addComment} className="btn-gold h-9 py-1">{tx('Add')}</button>
          </div>
          <p className="mt-2 text-[12px] text-muted">{tx('Comments are collected in the workflow\'s comment list (CRS); the authoring company responds and you close them.')} <Link href={`${DCC_BASE}/workflows/${w.id}?tab=crs`} className="text-gold">{tx('Open the list')}</Link></p>
        </div>
      )}
    </form>
  );
}
