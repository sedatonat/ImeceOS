import { amountInput } from '@/lib/format';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { Pill, Props, Section, Select } from '@/components/ui';
import { FORM_TYPE, ITP_STATUS, PARTIES, PARTY, PHASE, POINT, QC, RESULT, discLabel, isHold } from '@/lib/qaqc';
import { Chips, Empty, NotInstalled, Point, lookups } from '../../ui';
import { deleteActivity, saveActivity, setItpStatus } from '../../actions';
import DeleteButton from '@/components/DeleteButton';

export const dynamic = 'force-dynamic';

const PT = ['P', 'H', 'W', 'R', 'S', '-'];

function ActivityForm({ itpId, a, checklists, nextSeq }: { itpId: string; a?: any; checklists: any[]; nextSeq: number }) {
  return (
    <form action={saveActivity.bind(null, itpId)} className="grid gap-2 sm:grid-cols-6">
      {a && <input type="hidden" name="id" value={a.id} />}
      <label className="block"><span className="label">{tx('Sequence')}</span><input name="seq" defaultValue={amountInput(a ? Number(a.seq) : nextSeq, 6)} inputMode="decimal" className="input" /></label>
      <label className="block sm:col-span-3"><span className="label">{tx('Activity')}</span><input name="activity" defaultValue={a?.activity ?? ''} required className="input" /></label>
      <label className="block"><span className="label">{tx('Phase')}</span><Select name="phase" defaultValue={a?.phase ?? 'DURING'} className="input">{Object.entries(PHASE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></label>
      <label className="block"><span className="label">{tx('Record type')}</span><Select name="form_type" defaultValue={a?.form_type ?? 'WIR'} className="input">{['WIR', 'MIR', 'TEST', 'SURV'].map((k) => <option key={k} value={k}>{FORM_TYPE[k]}</option>)}</Select></label>
      <label className="block sm:col-span-2"><span className="label">{tx('Reference (specification / standard)')}</span><input name="reference" defaultValue={a?.reference ?? ''} className="input" /></label>
      <label className="block sm:col-span-2"><span className="label">{tx('Acceptance criteria')}</span><input name="criteria" defaultValue={a?.criteria ?? ''} className="input" /></label>
      <label className="block"><span className="label">{tx('Method')}</span><input name="method" defaultValue={a?.method ?? ''} className="input" /></label>
      <label className="block"><span className="label">{tx('Frequency')}</span><input name="frequency" defaultValue={a?.frequency ?? ''} className="input" /></label>
      <label className="block sm:col-span-2"><span className="label">{tx('Checklist')}</span><Select name="checklist_id" defaultValue={a?.checklist_id ?? ''} className="input"><option value="">—</option>{checklists.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</Select></label>
      <label className="block"><span className="label">{tx('Record / document')}</span><input name="record" defaultValue={a?.record ?? ''} className="input" /></label>
      {PARTIES.map(([k, l]) => (
        <label key={k} className="block"><span className="label">{l}</span><select name={k} defaultValue={a?.[k] ?? (k === 'p_contractor' ? 'P' : k === 'p_qc' ? 'H' : '-')} className="input">{PT.map((p) => <option key={p} value={p}>{p === '-' ? tx('— none') : `${p} · ${POINT[p].desc.split(' · ')[1]?.split(':')[0] ?? ''}`}</option>)}</select></label>))}
      <div className="flex items-end"><button className="btn-gold w-full">{a ? tx('Save') : tx('Add')}</button></div>
    </form>
  );
}

/** ITP detail: activity table (party × intervention code), approval status, activity × location progress matrix. */
export default async function Itp(props: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; lv?: string; edit?: string; ok?: string; err?: string }> }) {
  const sp = await props.searchParams;
  const params = await props.params;
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const { data: x } = await supabase.from('qc_itps').select('*').eq('id', params.id).maybeSingle();
  if (!x) notFound();
  const [ac, cl, st, dc, dept] = await Promise.all([
    supabase.from('qc_itp_activities').select('*').eq('itp_id', x.id).order('seq'),
    supabase.from('qc_checklists').select('id, code, name').eq('is_active', true).order('code'),
    supabase.from('qc_activity_status').select('*'),
    x.project_id ? supabase.from('dc_documents').select('id, number, title').eq('project_id', x.project_id).eq('doc_type', 'ITP').limit(100) : Promise.resolve({ data: [] as any[] }),
    supabase.rpc('qc_is_dept'),
  ]);
  const [{ data: party }, { data: me }] = await Promise.all([supabase.rpc('qc_party'), supabase.auth.getUser()]);
  const reviewer = ['CONSULTANT', 'CLIENT'].includes(party) || (await supabase.from('profiles').select('role').eq('id', me.user?.id ?? '').single()).data?.role === 'admin';
  const acts = ac.data ?? [];
  const editable = x.is_template ? !!dept.data : ['DRAFT', 'REJECTED'].includes(x.status) || !!dept.data;
  const tab = sp.tab === 'matrix' && !x.is_template ? 'matrix' : 'acts';
  const lv = sp.lv === 'room' ? 'room' : 'floor';
  const locs = L.locations.filter((l: any) => l.project_id === x.project_id && l.kind === lv);
  const S = Object.fromEntries((st.data ?? []).filter((s: any) => acts.some((a: any) => a.id === s.activity_id)).map((s: any) => [`${s.activity_id}:${s.location_id ?? ''}`, s]));
  const cell = (a: any, locId: string) => S[`${a.id}:${locId}`] ?? (a.phase === 'BEFORE' ? S[`${a.id}:`] : undefined);
  const next: [string, string, string][] = x.is_template ? [] : ({
    DRAFT: [['SUBMITTED', tx('Send for consultant approval'), 'btn-gold']],
    SUBMITTED: [['APPROVED', tx('Approved · A'), 'btn-gold'], ['APPROVED_NOTES', tx('Approved with notes · B'), 'btn-ghost'], ['REJECTED', tx('Rejected · C'), 'btn-danger']],
    APPROVED_NOTES: [['DRAFT', tx('Revise (new rev)'), 'btn-ghost']], REJECTED: [['DRAFT', tx('Revise (new rev)'), 'btn-ghost']], APPROVED: [['DRAFT', tx('Revise (new rev)'), 'btn-ghost'], ['SUPERSEDED', tx('Replaced'), 'btn-ghost']],
  } as Record<string, [string, string, string][]>)[x.status] ?? [];

  return (
    <div className="min-w-0">
      <div className="antet bg-canvas border-b border-border px-4 py-4 sm:px-6 sm:py-5">
        <p className="kicker">{tx('QA / QC ·')}{' '}<Link href={`${QC}/itp${x.is_template ? '?tab=tpl' : ''}`} className="hover:text-ink">{x.is_template ? tx('ITP template') : tx('project ITP')}</Link></p>
        <div className="mt-1 flex flex-wrap items-center gap-2"><h1 className="tracking-[-0.01em] text-[22px] font-semibold"><span className="code me-2 !text-[18px]">{x.number}</span>{x.title}</h1><span className="text-[12px] text-muted">rev {x.rev}</span><Pill tone={ITP_STATUS[x.status]?.tone}>{ITP_STATUS[x.status]?.l}</Pill></div>
        <p className="mt-1 text-[12px] text-muted">{discLabel(x.discipline)}{x.work_type ? ` · ${x.work_type}` : ''}{x.project_id ? ` · ${L.pj[x.project_id]?.job_no}` : ''}{x.vendor_id ? ` · ${L.vn[x.vendor_id]}` : ''} · {acts.length}{' '}{tx('activities ·')}{' '}{acts.filter(isHold).length}{' '}{tx('hold points')}</p>
        {x.status === 'SUBMITTED' ? (reviewer ? (
          <form action={setItpStatus.bind(null, x.id)} className="mt-3 flex flex-wrap items-end gap-2">
            <label className="block min-w-[260px] flex-1"><span className="label">{PARTY[party] ?? tx('Approved by')}{' '}{tx('note')}</span><input name="approval_note" className="input" placeholder={tx('Comment for B / C')} /></label>
            {next.map(([to, l, c]) => <button key={to} name="to" value={to} className={c}>{l}</button>)}
          </form>) : <p className="mt-2 text-[12px] text-muted">{tx('The consultant / employer will decide with their own user; the decision and note reach you as a notification.')}</p>)
          : next.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{next.map(([to, l, c]) => (
            <form key={to} action={setItpStatus.bind(null, x.id)}><input type="hidden" name="to" value={to} /><button className={c}>{l}</button></form>))}</div>}
        {x.approval_note && <p className="mt-2 text-[12px]"><span className="text-muted">{tx('Approval note (')}{L.who[x.approved_by] ?? '—'}):</span> {x.approval_note}</p>}
      </div>
      <div className="space-y-4 p-4 sm:p-6">
        {!x.is_template && <Chips items={[['acts', tx('Activities')], ['matrix', tx('Progress matrix')]]} cur={tab} href={(k) => `${QC}/itp/${x.id}${k === 'matrix' ? '?tab=matrix' : ''}`} />}
        {tab === 'acts' ? (
          <>
            <Section title={tx('Activities')} sub={tx('Party columns: Contractor · QC · Consultant · Employer · 3rd party / laboratory')} pad={false}>
              {acts.length ? <div className="overflow-x-auto"><table className="tbl min-w-[1100px]">
                <thead><tr><th className="w-12">#</th><th>{tx('Activity')}</th><th>{tx('Reference · criteria')}</th><th>{tx('Method · frequency')}</th><th>{tx('Record')}</th>{PARTIES.map(([k, l]) => <th key={k} className="w-10 text-center" title={l}>{l.split(' ')[0].slice(0, 4)}</th>)}<th /></tr></thead>
                <tbody>{acts.map((a: any, i: number) => (
                  <tr key={a.id} className={isHold(a) ? 'bg-danger/[0.03]' : ''}>
                    <td className="tabular-nums">{Number(a.seq)}</td>
                    <td className="max-w-[260px]">{(i === 0 || acts[i - 1].phase !== a.phase) && <span className="block text-[10px] uppercase tracking-wider text-muted">{PHASE[a.phase]}</span>}<span className="font-medium">{a.activity}</span><span className="block text-[11px] text-muted">{FORM_TYPE[a.form_type]}{a.checklist_id ? ` · ${cl.data?.find((c: any) => c.id === a.checklist_id)?.code ?? ''}` : ''}</span></td>
                    <td className="max-w-[220px] text-[12px]">{a.reference}<span className="block text-muted">{a.criteria}</span></td>
                    <td className="text-[12px]">{a.method}<span className="block text-muted">{a.frequency}</span></td>
                    <td className="text-[12px]">{a.record}</td>
                    {PARTIES.map(([k]) => <td key={k} className="text-center"><Point v={a[k]} /></td>)}
                    <td className="whitespace-nowrap text-end">
                      {!x.is_template && x.status.startsWith('APPROVED') && <Link href={`${QC}/inspections/new?activity=${a.id}&kind=${a.form_type}&p=${x.project_id}`} className="text-[12px] text-gold">{tx('Request →')}</Link>}
                      {editable && <Link href={`${QC}/itp/${x.id}?edit=${a.id}#edit`} className="ms-2 text-[12px] text-muted hover:text-ink">{tx('edit')}</Link>}
                    </td>
                  </tr>))}</tbody>
              </table></div> : <div className="p-4"><Empty t={tx('No activities')} text={tx('Add the first activity below.')} /></div>}
            </Section>
            {editable && sp.edit && acts.find((a: any) => a.id === sp.edit) && (
              <div id="edit"><Section title={tx('Edit activity')} action={<Link href={`${QC}/itp/${x.id}`} className="text-[12px] text-muted">{tx('Close')}</Link>}>
                <ActivityForm itpId={x.id} a={acts.find((a: any) => a.id === sp.edit)} checklists={cl.data ?? []} nextSeq={0} />
                <form action={deleteActivity.bind(null, x.id)} className="mt-2 text-end"><input type="hidden" name="id" value={sp.edit} /><DeleteButton what={acts.find((a: any) => a.id === sp.edit)?.activity} className="text-[12px] text-danger">{tx('Delete activity')}</DeleteButton></form>
              </Section></div>)}
            {editable && <Section title={tx('Add activity')}><ActivityForm itpId={x.id} checklists={cl.data ?? []} nextSeq={(Number(acts[acts.length - 1]?.seq ?? 0) || 0) + 1} /></Section>}
            {!editable && <p className="text-[12px] text-muted">{tx('Only Quality can change an approved ITP; to change it, open a new revision with “Revise”.')}</p>}
          </>
        ) : (
          <Section title={tx('Activity × location')} sub={tx('Each cell is the latest inspection at that location. Clicking an empty cell opens the request form for that activity and location.')} action={<div className="seg">{[['floor', tx('Floor')], ['room', tx('Room')]].map(([k, l]) => <Link key={k} href={`${QC}/itp/${x.id}?tab=matrix&lv=${k}`} className={lv === k ? 'on' : ''}>{l}</Link>)}</div>} pad={false}>
            {locs.length ? <div className="overflow-x-auto"><table className="tbl min-w-[700px]">
              <thead><tr><th className="sticky start-0 z-10 bg-surface">{tx('Activity')}</th>{locs.map((l: any) => <th key={l.id} className="text-center">{l.code}</th>)}</tr></thead>
              <tbody>{acts.map((a: any) => (
                <tr key={a.id}><td className="sticky start-0 z-10 max-w-[240px] bg-surface text-[12px]"><span className="tabular-nums text-muted">{Number(a.seq)}</span> {a.activity} {isHold(a) && <Point v="H" />}</td>
                  {locs.map((l: any) => { const c = cell(a, l.id); return (
                    <td key={l.id} className="p-1 text-center">{c ? (
                      <Link href={`${QC}/inspections/${c.number}`} title={`${c.number} · ${c.result ? RESULT[c.result].l : c.status}`} className={`block rounded-md py-1.5 text-[11px] font-semibold ${c.result === 'A' ? 'bg-ok/20 text-ok' : c.result === 'B' ? 'bg-ok/10 text-ok' : c.result === 'C' ? 'bg-danger/20 text-danger' : 'bg-warn/15 text-warn'}`}>{c.result ?? (c.status === 'DRAFT' ? 'T' : '…')}{c.attempt > 1 ? `·${c.attempt}` : ''}</Link>
                    ) : <Link href={`${QC}/inspections/new?activity=${a.id}&kind=${a.form_type}&loc=${l.id}&p=${x.project_id}`} className="block rounded-md border border-dashed border-border py-1.5 text-[11px] text-muted/60 hover:border-gold hover:text-gold">+</Link>}</td>); })}
                </tr>))}</tbody>
            </table></div> : <div className="p-4"><Empty t={tx('No locations in this project')} text={tx('Set up the location tree (block › floor › room) on the QA/QC › Locations screen.')} action={<Link href="/app/site/ncr/locations" className="btn-ghost">{tx('Locations')}</Link>} /></div>}
            <p className="px-4 py-2 text-[11px] text-muted">{tx('A green · B light green · C red · … pending · ·2 second inspection. BEFORE activities pass once for the whole project.')}</p>
          </Section>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          <Props title={tx('Plan')} rows={[[tx('Project'), x.project_id ? `${L.pj[x.project_id]?.job_no} · ${L.pj[x.project_id]?.name}` : tx('Template')], [tx('Subcontractor'), L.vn[x.vendor_id]], ['WPS', x.wps_code], [tx('Manager'), L.who[x.manager_id]], [tx('Approver'), L.who[x.approver_id]], [tx('Approved by'), L.who[x.approved_by]], [tx('Approval date'), x.approved_on], [tx('Note'), x.note]]} />
          {!x.is_template && dept.data && (
            <form action={setItpStatus.bind(null, x.id)} className="card space-y-2 p-4"><input type="hidden" name="to" value={x.status} />
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx('DCC link')}</p>
              <Select name="dcc_document_id" defaultValue={x.dcc_document_id ?? ''} className="input"><option value="">{tx('— ITP document in DCC —')}</option>{(dc.data ?? []).map((d: any) => <option key={d.id} value={d.id}>{d.number} · {d.title}</option>)}</Select>
              <p className="text-[11px] text-muted">{tx('The ITP goes to the consultant through a DCC transmittal and review workflow; the review code is recorded here as A / B / C.')}</p>
              <button className="btn-ghost">{tx('Link it')}</button>
              {x.dcc_document_id && <Link href={`/app/dcc/documents/${x.dcc_document_id}`} className="ms-2 text-[12px] text-gold">{tx('Open document →')}</Link>}
            </form>)}
        </div>
      </div>
    </div>
  );
}
