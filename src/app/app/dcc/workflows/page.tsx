import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { Search, Eye } from 'lucide-react';
import { companyNames, dccPage, curProject, pickerOptions } from '@/lib/dcc-server';
import { loadEff } from '@/lib/perms';
import { loadCfg, outcomeOf } from '@/lib/dcc-config';
import { displayName } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { DCC_BASE, DCC_MOD, STEP_ST, WF_ST, stepSt, today, daysLate, like } from '@/lib/dcc';
import { DHead, Tag, Menu, MSubmit, Btn, Ok, qs } from '../kit';
import SelectAll from '../SelectAll';
import Picker from '../Picker';
import { initiatorTool } from '../wf-actions';
import { istDay } from '@/lib/day';

type SP = { mine?: string; initiated?: string; wst?: string; sst?: string; tpl?: string; outcome?: string; wfno?: string; docno?: string; who?: string; name?: string; step?: string; df?: string; d1?: string; d2?: string; q?: string; group?: string; sort?: string; page?: string; ok?: string };
const PER = 50;

/** Workflow search (Aconex Workflows › Search): criteria, “Only my tasks”, grouping by workflow, initiator tools. */
export default async function WorkflowSearch(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase: s, user, profile, org } = await dccPage();
  const p = await curProject();
  const cfg = await loadCfg(s, p || null);
  const t = today();
  const group = sp.group === 'doc' || sp.group === 'none' ? sp.group : 'wf';
  const SEL = 'id, review_id, step_id, revision_id, status, outcome, comment, assignees, date_in, date_due, original_due, completed_at, sub_review_id, dc_review_steps!inner(name, seq, stage, reviewers), dc_reviews!dc_wf_doc_steps_review_id_fkey!inner(id, number, title, status, initiator, initiator_org, template_id, review_set_id, project_id, started_at, due_date, outcome, dc_wf_templates(name), dc_orgs!dc_reviews_initiator_org_fkey(code, name)), dc_revisions(rev, dc_documents!dc_revisions_document_id_fkey(id, number, title))';
  let q: any = s.from('dc_wf_doc_steps').select(SEL);
  if (sp.mine === '1') q = q.contains('assignees', [user.id]).eq('status', 'in_progress');
  if (sp.initiated === '1') q = q.eq('dc_reviews.initiator', user.id);
  if (p) q = q.eq('dc_reviews.project_id', p);
  // Opened without a search: the workflows still running.
  const wst = sp.wst ?? (Object.keys(sp).some((k) => k !== 'ok') ? '' : 'active');
  if (wst) q = q.eq('dc_reviews.status', wst);
  if (sp.tpl) q = q.eq('dc_reviews.template_id', sp.tpl);
  if (sp.wfno) q = q.ilike('dc_reviews.number', like(sp.wfno));
  if (sp.name) q = q.ilike('dc_reviews.title', like(sp.name));
  if (sp.step) q = q.ilike('dc_review_steps.name', like(sp.step));
  if (sp.sst === 'overdue') q = q.eq('status', 'in_progress').lt('date_due', t);
  else if (sp.sst) q = q.eq('status', sp.sst);
  if (sp.outcome === 'pending') q = q.is('outcome', null).in('status', ['in_progress', 'not_started']);
  else if (sp.outcome) q = q.eq('outcome', sp.outcome);
  if (sp.who) q = q.contains('assignees', [sp.who.replace(/^u:/, '')]);
  const df = sp.df === 'in' ? 'date_in' : sp.df === 'done' ? 'completed_at' : 'date_due';
  if (sp.d1) q = q.gte(df, sp.d1);
  if (sp.d2) q = q.lte(df, df === 'date_due' ? sp.d2 : `${sp.d2}T23:59:59`);
  q = q.order(sp.sort === 'in' ? 'date_in' : 'date_due', { ascending: true, nullsFirst: false }).limit(1500);
  const [{ data: raw }, { data: tpls }, opts, firm, eff] = await Promise.all([q, s.from('dc_wf_templates').select('id, name').order('name'), pickerOptions(s, p || null), companyNames(s), loadEff(s, user.id, profile.role)]);
  let rows: any[] = raw ?? [];
  if (sp.docno) { const x = sp.docno.toLowerCase(); rows = rows.filter((r) => r.dc_revisions?.dc_documents?.number?.toLowerCase().includes(x)); }
  if (sp.q) { const x = sp.q.toLowerCase(); rows = rows.filter((r) => [r.dc_reviews?.number, r.dc_reviews?.title, r.dc_revisions?.dc_documents?.number, r.dc_revisions?.dc_documents?.title, r.dc_review_steps?.name, r.comment].some((v) => String(v ?? '').toLowerCase().includes(x))); }
  // Person names
  const uids = Array.from(new Set(rows.flatMap((r) => r.assignees ?? [])));
  const [{ data: profs }, { data: mem }, { data: home }] = await Promise.all([
    uids.length ? s.from('profiles').select('id, first_name, last_name, email').in('id', uids) : Promise.resolve({ data: [] as any[] }),
    uids.length ? s.from('dc_org_members').select('user_id, dc_orgs(code)').in('user_id', uids) : Promise.resolve({ data: [] as any[] }),
    s.from('dc_orgs').select('code').eq('is_home', true).maybeSingle(),
  ]);
  const pname = (u: string) => { const x = (profs ?? []).find((y: any) => y.id === u); const o = (mem ?? []).find((y: any) => y.user_id === u) as any; return `${x ? displayName(x) : '—'}${o?.dc_orgs?.code && o.dc_orgs.code !== home?.code ? ` - ${o.dc_orgs.code}` : ''}`; };
  const groups = new Map<string, any[]>();
  for (const r of rows) { const k = group === 'wf' ? r.review_id : group === 'doc' ? r.revision_id : 'all'; groups.set(k, [...(groups.get(k) ?? []), r]); }
  const base: Record<string, any> = { ...sp, wst, ok: undefined, page: undefined };
  const page = Math.max(1, Number(sp.page) || 1), pages = Math.ceil((group === 'none' ? rows.length / (PER * 4) : groups.size / PER));
  const shown: [string, any[]][] = group === 'none' ? [['all', rows.slice((page - 1) * PER * 4, page * PER * 4)]] : Array.from(groups.entries()).slice((page - 1) * PER, page * PER);
  const enters = org.is_home && eff.can(DCC_MOD.workflows, 'edit'); // the answer of a company with nobody on the system
  const sets = cfg.sets;
  const allOutcomes = Array.from(new Map(sets.flatMap((x) => x.labels).map((l) => [l.code, l])).values());

  return (
    <div>
      <DHead title={tx('Workflows · Search')} sub={tx('{org} · each row is the status of one document at one step (Workflow doc step)', { org: org.name })}
        right={<><Btn href={`${DCC_BASE}/workflows/templates`}>{tx('Templates')}</Btn><Btn href={`${DCC_BASE}/documents`} gold>{tx('Start workflow (from the register)')}</Btn></>} />
      {sp.ok && <Ok>{tx('Operation completed.')}</Ok>}
      <div className="space-y-3 p-4 sm:p-6">
        <form className="card bg-surface-2/40 p-4">
          <div className="grid gap-x-6 gap-y-2 md:grid-cols-2">
            {([
              ['wst', tx('Workflow status'), <select key="wst" id="f-wst" name="wst" defaultValue={wst} className="input h-9 py-1"><option value="">{tx('All')}</option>{Object.entries(WF_ST).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>],
              ['sst', tx('Step status'), <select key="sst" id="f-sst" name="sst" defaultValue={sp.sst ?? ''} className="input h-9 py-1"><option value="">{tx('All')}</option>{Object.entries(STEP_ST).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>],
              ['tpl', tx('Template'), <select key="tpl" id="f-tpl" name="tpl" defaultValue={sp.tpl ?? ''} className="input h-9 py-1"><option value="">{tx('All')}</option>{(tpls ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>],
              ['outcome', tx('Step outcome'), <select key="oc" id="f-outcome" name="outcome" defaultValue={sp.outcome ?? ''} className="input h-9 py-1"><option value="">{tx('All')}</option><option value="pending">{tx('Waiting (Pending)')}</option>{allOutcomes.map((l) => <option key={l.code} value={l.code}>{l.code} · {l.label}</option>)}</select>],
              ['wfno', tx('Workflow no.'), <input key="wfno" id="f-wfno" name="wfno" defaultValue={sp.wfno} className="input h-9 py-1" />],
              ['docno', tx('Document no.'), <input key="docno" id="f-docno" name="docno" defaultValue={sp.docno} className="input h-9 py-1" />],
              ['name', tx('Workflow name'), <input key="name" id="f-name" name="name" defaultValue={sp.name} className="input h-9 py-1" />],
              ['step', tx('Step name'), <input key="step" id="f-step" name="step" defaultValue={sp.step} className="input h-9 py-1" />],
            ] as [string, string, React.ReactNode][]).map(([k, l, el]) => (
              <div key={k} className="grid items-center gap-2 sm:grid-cols-[130px_1fr]"><label htmlFor={`f-${k}`} className="text-[13px] text-muted">{l}</label>{el}</div>
            ))}
            <div className="grid items-center gap-2 sm:grid-cols-[130px_1fr]"><span className="text-[13px] text-muted">{tx('Assigned to')}</span><Picker name="who" options={opts.filter((o: any) => o.v.startsWith('u:'))} initial={sp.who ? [sp.who] : []} single placeholder={tx('Search people')} /></div>
            <div className="grid items-center gap-2 sm:grid-cols-[130px_1fr]"><label htmlFor="f-df" className="text-[13px] text-muted">{tx('Date range filter')}</label>
              <div className="grid grid-cols-2 gap-1 sm:grid-cols-[minmax(0,1fr)_8.5rem_8.5rem]"><select id="f-df" name="df" defaultValue={sp.df ?? 'due'} className="input h-9 py-1 pe-1 ps-2 max-sm:col-span-2"><option value="due">{tx('Due by')}</option><option value="in">{tx('Date received in step')}</option><option value="done">{tx('Completion')}</option></select>
                <DateField aria-label={tx('Start')} name="d1" defaultValue={sp.d1} className="input h-9 min-w-0 px-2 py-1" /><DateField aria-label={tx('End')} name="d2" defaultValue={sp.d2} className="input h-9 min-w-0 px-2 py-1" /></div></div>
            <div className="grid items-center gap-2 sm:grid-cols-[130px_1fr] md:col-span-2"><label htmlFor="f-q" className="text-[13px] text-muted">{tx('General search')}</label><input id="f-q" name="q" defaultValue={sp.q} className="input h-9 py-1" placeholder={tx('No., name, document, comment…')} /></div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border pt-3 text-[13px]">
            <label className="flex items-center gap-1.5"><input type="checkbox" name="mine" value="1" defaultChecked={sp.mine === '1'} />{tx('Only my tasks')}</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" name="initiated" value="1" defaultChecked={sp.initiated === '1'} />{tx('Initiated by me')}</label>
            <label htmlFor="f-g" className="ms-2 text-muted">{tx('Group by')}</label><select id="f-g" name="group" defaultValue={group} className="input h-8 w-40 py-0"><option value="wf">{tx('Workflow no.')}</option><option value="doc">{tx('Controlled document')}</option><option value="none">{tx('No grouping')}</option></select>
            <label htmlFor="f-s" className="text-muted">{tx('Sort')}</label><select id="f-s" name="sort" defaultValue={sp.sort ?? 'due'} className="input h-8 w-36 py-0"><option value="due">{tx('Due by')}</option><option value="in">{tx('Date in')}</option></select>
            <Link href="?" className="ms-auto text-muted hover:text-ink">{tx('Clear')}</Link>
            <button className="flex h-8 items-center gap-1 rounded-md bg-ink px-5 font-semibold text-canvas"><Search size={13} />{tx('Search')}</button>
          </div>
        </form>

        <form>
          <div className="mb-2 flex items-center gap-2"><SelectAll name="sel" /><span className="ms-auto text-[12px] text-muted">{tx('{a} document-steps · {b} workflows', { a: rows.length, b: new Set(rows.map((r) => r.review_id)).size })}</span></div>
          <div className="card overflow-x-auto">
            <table className="tbl min-w-[1100px]">
              <thead><tr><th className="w-8" /><th>{tx('Document no.')}</th><th>Rev</th><th>{tx('Step')}</th><th>{tx('Action')}</th><th>{tx('Assigned to')}</th><th>{tx('Step outcome')}</th><th>{tx('Step status')}</th><th>{tx('Date received in step')}</th><th>{tx('Due by')}</th></tr></thead>
              {shown.map(([k, rs]) => {
                const w = rs[0].dc_reviews;
                const set = cfg.set(w?.review_set_id);
                const initiator = w?.initiator_org === org.id || org.is_home;
                return (
                  <tbody key={k}>
                    {group !== 'none' && (
                      <tr className="bg-surface-2/60">
                        <td colSpan={10} className="py-1.5">
                          <div className="flex flex-wrap items-center gap-3 text-[13px]">
                            {group === 'wf' && initiator && w?.status === 'active' && (
                              <Menu label={tx('Initiator tools')}>
                                <MSubmit formAction={initiatorTool} name="tool" value={`skip:${w.id}`}>{tx('Skip selected steps')}</MSubmit>
                                <MSubmit formAction={initiatorTool} name="tool" value={`terminate_doc:${w.id}`}>{tx('Remove selected documents from workflow')}</MSubmit>
                                <Link href={`${DCC_BASE}/workflows/${w.id}?tab=tools`} className="block rounded-lg px-3 py-1.5 text-[13px] hover:bg-surface-2">{tx('Reassign · terminate…')}</Link>
                              </Menu>
                            )}
                            {group === 'wf' ? <>
                              <span><span className="text-muted">{tx('Workflow no.')}:</span> <Link href={`${DCC_BASE}/workflows/${w?.id}`} className="font-semibold text-gold">{w?.number}</Link></span>
                              <span className="truncate"><span className="text-muted">{tx('Name')}:</span> {w?.title}</span>
                              <Tag tone={WF_ST[w?.status]?.tone}>{WF_ST[w?.status]?.label}</Tag>
                              <span className="text-muted">{w?.dc_wf_templates?.name} · {w?.dc_orgs?.code}</span>
                            </> : <span><span className="text-muted">{tx('Controlled document')}:</span> <b>{rs[0].dc_revisions?.dc_documents?.number}</b> rev {rs[0].dc_revisions?.rev} · {rs[0].dc_revisions?.dc_documents?.title}</span>}
                          </div>
                        </td>
                      </tr>
                    )}
                    {rs.sort((a, b) => (a.dc_review_steps?.seq ?? 0) - (b.dc_review_steps?.seq ?? 0) || String(a.dc_revisions?.dc_documents?.number).localeCompare(String(b.dc_revisions?.dc_documents?.number))).map((r) => {
                      const st = STEP_ST[stepSt(r)];
                      const oc = r.outcome ? outcomeOf(set, r.outcome) : null;
                      const mine = (r.assignees ?? []).includes(user.id) && r.status === 'in_progress';
                      const late = r.status === 'in_progress' && r.date_due && r.date_due < t ? daysLate(r.date_due) : r.completed_at && r.date_due && istDay(r.completed_at) > r.date_due ? daysLate(r.date_due) - daysLate(istDay(r.completed_at)) : 0;
                      return (
                        <tr key={r.id}>
                          <td><input type="checkbox" name="sel" value={r.id} aria-label={tx('Select')} /></td>
                          <td className="whitespace-nowrap font-mono text-[12px]"><Link href={`${DCC_BASE}/documents/${r.dc_revisions?.dc_documents?.id}`} className="hover:text-gold">{r.dc_revisions?.dc_documents?.number}</Link>{group !== 'wf' && <div className="font-sans text-[11px] text-muted">{r.dc_reviews?.number}</div>}</td>
                          <td>{r.dc_revisions?.rev}</td>
                          <td className="text-[13px]">{r.dc_review_steps?.name}</td>
                          <td>{mine || (enters && r.status === 'in_progress' && !r.assignees?.length) ? <Link href={`${DCC_BASE}/workflows/${r.review_id}/review?step=${r.step_id}`} className="inline-flex items-center gap-1 rounded-md bg-gold px-2 py-0.5 text-[12px] font-medium text-on-gold">{mine ? tx('Review now') : tx('Enter the answer')}</Link> : <Link href={`${DCC_BASE}/workflows/${r.review_id}`} aria-label={tx('Show this workflow')} className="text-muted hover:text-ink"><Eye size={14} /></Link>}</td>
                          <td className="text-[12px] leading-tight">{(r.assignees ?? []).slice(0, 3).map((u: string) => <div key={u}>{pname(u)}</div>)}{(r.assignees ?? []).length > 3 && <div className="text-muted">+{r.assignees.length - 3}</div>}{!r.assignees?.length && firm(r.dc_review_steps?.reviewers)}</td>
                          <td>{oc ? <Tag tone={oc.color}>{oc.code} · {oc.label}</Tag> : r.status === 'in_progress' || r.status === 'not_started' ? <span className="text-[13px] text-muted">{tx('Awaiting')}</span> : '—'}</td>
                          <td><Tag tone={st.tone}>{st.label}</Tag></td>
                          <td className="whitespace-nowrap text-[13px]">{fmtDate(r.date_in)}</td>
                          <td className={`whitespace-nowrap text-[13px] ${stepSt(r) === 'overdue' ? 'font-semibold text-danger' : ''}`}>{fmtDate(r.date_due)}{late > 0 && <div className="text-[11px] font-normal text-danger">{tx('{n} days late', { n: late })}</div>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                );
              })}
            </table>
            {!rows.length && <p className="py-12 text-center text-sm text-muted">{tx('No workflows match the criteria.')}</p>}
          </div>
        </form>
        {pages > 1 && (
          <div className="flex items-center justify-end gap-2 text-[13px]">
            {page > 1 && <Link href={qs(base, { page: String(page - 1) })} className="btn-ghost h-8 py-1">{tx('← Previous')}</Link>}
            <span>{tx('Page')} {page} / {pages}</span>
            {page < pages && <Link href={qs(base, { page: String(page + 1) })} className="btn-ghost h-8 py-1">{tx('Next →')}</Link>}
          </div>
        )}
      </div>
    </div>
  );
}
