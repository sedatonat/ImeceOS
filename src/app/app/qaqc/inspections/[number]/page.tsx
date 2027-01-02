import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActive, displayName } from '@/lib/session';
import { DetailLayout, Pill, Props, Section, Stepper, Timeline, flowSteps } from '@/components/ui';
import { DECISION, INSP_STATUS, inspFlow, ITEM_KIND, KIND, PARTY, PUNCH_STATUS, QC, RESULT, dayOf, discLabel, dt, itemFails, limits, today, type Answer, type CItem } from '@/lib/qaqc';
import { Cat, NotInstalled, Point, lookups } from '../../ui';
import { decideHold, markNoShow, moveInspection, ncrFromInspection, recordResult, reinspect, setWetRequired } from '../../actions';
import WetUpload from '../../WetUpload';
import { fmtTime, amountInput } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { istDay } from '@/lib/day';
import ConfirmButton from '@/components/ConfirmButton';

export const dynamic = 'force-dynamic';

/** Inspection record: checklist (filled in on the phone), result A/B/C, automatic punch / NCR, re-inspection chain. */
export default async function Inspection(props: { params: Promise<{ number: string }>; searchParams: Promise<{ ok?: string; err?: string; warn?: string }> }) {
  const params = await props.params;
  const { supabase, profile } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const { data: i } = await supabase.from('qc_inspections').select('*').eq('number', params.number).maybeSingle();
  if (!i) notFound();
  const [{ data: party }, { data: mgr }, { data: sg }, { data: wetNeed }, { data: wetFile }] = await Promise.all([supabase.rpc('qc_party'), supabase.rpc('qc_is_manager'), supabase.from('qc_signoffs').select('*').eq('inspection_id', i.id).order('signed_at'),
    supabase.rpc('qc_wet_needed', { pj: i.project_id, k: i.kind, own: i.wet_sign_required }),
    i.wet_attachment_id ? supabase.from('attachments').select('id, file_name, created_at').eq('id', i.wet_attachment_id).maybeSingle() : Promise.resolve({ data: null as any })]);
  const [cl, act, itp, chain, pun, rev, pol, ncr] = await Promise.all([
    i.checklist_id ? supabase.from('qc_checklists').select('code, name, items, version').eq('id', i.checklist_id).single() : Promise.resolve({ data: null as any }),
    i.activity_id ? supabase.from('qc_itp_activities').select('*').eq('id', i.activity_id).single() : Promise.resolve({ data: null as any }),
    i.itp_id ? supabase.from('qc_itps').select('id, number, title, rev').eq('id', i.itp_id).single() : Promise.resolve({ data: null as any }),
    supabase.from('qc_inspections').select('id, number, attempt, result, status, planned_at, parent_id').or(`id.eq.${i.parent_id ?? i.id},parent_id.eq.${i.parent_id ?? i.id},parent_id.eq.${i.id}`).order('attempt'),
    supabase.from('qc_punch').select('id, number, title, category, status').eq('inspection_id', i.id),
    i.dc_revision_id ? supabase.from('dc_revisions').select('rev, state, review_code, document:document_id(id, number, title)').eq('id', i.dc_revision_id).single() : Promise.resolve({ data: null as any }),
    i.po_line_id ? supabase.from('po_lines_r').select('item_no, description, qty, unit, po:po_id(id, number)').eq('id', i.po_line_id).single() : Promise.resolve({ data: null as any }),
    i.ncr_id ? supabase.from('ncr').select('id, number, status, severity').eq('id', i.ncr_id).single() : Promise.resolve({ data: null as any }),
  ]);
  const items: CItem[] = cl.data?.items ?? [];
  const ans: Answer[] = i.answers ?? [];
  const signs = sg ?? [];
  const mine = signs.find((x: any) => x.party === party);
  const myRole = (i.required_parties ?? []).includes(party) ? 'H' : (i.witness_parties ?? []).includes(party) ? 'W' : null;
  const open = ['SUBMITTED', 'SCHEDULED'].includes(i.status) || (i.status === 'INSPECTED' && !i.result);
  const canFill = open && !mine && party === 'QC';                       // Quality: checklist + decision
  const canSign = open && !mine && party !== 'QC' && !!myRole;           // consultant / employer / 3rd party: own decision
  const parties = [...(i.required_parties ?? []).map((p: string) => [p, 'H']), ...(i.witness_parties ?? []).map((p: string) => [p, 'W'])] as [string, string][];
  const steps = i.status === 'CANCELLED' ? flowSteps(inspFlow(!!wetNeed), 'DRAFT', { bad: ['DRAFT'] }) : flowSteps(inspFlow(!!wetNeed), i.status, { bad: i.result === 'C' ? ['INSPECTED'] : [] });
  const late = ['SUBMITTED', 'SCHEDULED'].includes(i.status) && i.planned_at && istDay(i.planned_at) < today();

  return (
    <div className="min-w-0">
      <div className="antet bg-canvas border-b border-border px-4 py-4 sm:px-6 sm:py-5">
        <p className="kicker">QA / QC · {KIND[i.kind]?.l} · <Link href={`${QC}/inspections`} className="hover:text-ink">{tx('inspection requests')}</Link></p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="tracking-[-0.01em] text-[22px] font-semibold leading-tight"><span className="code me-2 !text-[18px]">{i.number}</span>{i.title}</h1>
          <Pill tone={INSP_STATUS[i.status]?.tone}>{INSP_STATUS[i.status]?.l}</Pill>
          {i.result && <Pill tone={RESULT[i.result].tone}>{RESULT[i.result].l}</Pill>}
          {i.attempt > 1 && <Pill tone="info">{i.attempt}{tx('. inspection')}</Pill>}
          {i.short_notice && <Pill tone="warn">{tx('Short notice')}</Pill>}
          {late && <Pill tone="danger">{tx('Past date')}</Pill>}
        </div>
        <p className="mt-1 text-[12px] text-muted">{L.pj[i.project_id]?.job_no} · {L.loc[i.location_id] ? `${L.loc[i.location_id].code} · ${L.loc[i.location_id].name}` : i.location_text ?? tx('no location')} · {discLabel(i.discipline)}{' '}{tx('· planned')}{' '}{dt(i.planned_at)}</p>
        <div className="mt-4"><Stepper steps={steps} /></div>
      </div>
      <DetailLayout
        main={<>
          {i.hold_override && <p className="rounded-lg border border-warn/60 bg-warn/10 px-3 py-2 text-[13px]">{tx('Sent before the previous hold point was passed · reason:')}{' '}{i.hold_override} · {L.who[i.hold_override_by] ?? ''}</p>}
          {act.data && (
            <Section title={tx('ITP activity · {seq} · {activity}', { seq: Number(act.data.seq), activity: act.data.activity })} sub={itp.data ? `${itp.data.number} rev ${itp.data.rev} · ${itp.data.title}` : ''} action={itp.data && <Link href={`${QC}/itp/${itp.data.id}`} className="text-[12px] text-gold">ITP →</Link>}>
              <div className="grid gap-3 text-[13px] sm:grid-cols-3">
                <div><p className="label">{tx('Acceptance criteria')}</p><p>{act.data.criteria ?? '—'}</p></div>
                <div><p className="label">{tx('Reference · method')}</p><p>{[act.data.reference, act.data.method].filter(Boolean).join(' · ') || '—'}</p></div>
                <div><p className="label">{tx('Intervention')}</p><div className="flex gap-1">{['p_contractor', 'p_qc', 'p_consultant', 'p_client', 'p_third'].map((k) => <Point key={k} v={act.data[k]} />)}</div><p className="mt-1 text-[11px] text-muted">{tx('Contractor · QC · consultant · employer · 3rd party')}</p></div>
              </div>
            </Section>)}

          {i.status === 'HOLD_REQUEST' && (
            <Section title={tx('Hold point override request')} sub={tx('Requested by {v0} · reason: {v1}', { v0: L.who[i.hold_override_by] ?? '—', v1: i.hold_override ?? '' })}>
              {mgr ? (
                <form action={decideHold.bind(null, i.number)} className="flex flex-wrap items-end gap-2">
                  <label className="block min-w-[240px] flex-1"><span className="label">{tx('Note (rejection reason)')}</span><input name="note" className="input" /></label>
                  <button name="decision" value="approve" className="btn-gold" disabled={i.hold_override_by === profile.id && profile.role !== 'admin'}>{tx('Approve override · send to consultant')}</button>
                  <button name="decision" value="reject" className="btn-danger">{tx('Reject')}</button>
                </form>) : <p className="text-[13px] text-muted">{tx('Waiting for approval by the Quality manager (QC team lead). The consultant is notified once approved.')}</p>}
            </Section>)}

          <Section title={tx('Digital signatures')} sub={tx('H: party whose signature is required · W: invited witness. Each party signs with their own user; any C → rejection, once all H signatures are complete the worst code is the result.')} pad={false}>
            <ul className="divide-y divide-border/60">{parties.map(([p, k]) => { const x = signs.find((y: any) => y.party === p); return (
              <li key={p} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[13px]">
                <Point v={k} /><span className="min-w-[150px] font-medium">{PARTY[p] ?? p}</span>
                {x ? <><Pill tone={DECISION[x.decision]?.tone}>{DECISION[x.decision]?.l}</Pill><span className="text-muted">{L.who[x.user_id] ?? ''} · {dt(x.signed_at)}</span>{x.comment && <span className="w-full ps-9 text-[12px]">{x.comment}</span>}
                  <span className="w-full truncate ps-9 font-mono text-[10px] text-muted/70" title={tx('Signature digest (sha256): generated from user, time, decision and checklist answers')}>{tx('signature')}{' '}{x.sig_hash?.slice(0, 16)}…</span></>
                  : <><span className="text-muted">{tx('awaiting signature')}</span>
                    {k === 'W' && party === 'QC' && open && <form action={markNoShow.bind(null, i.number)} className="ms-auto"><input type="hidden" name="party" value={p} /><button className="text-[12px] text-muted hover:text-warn">{tx('Record as no-show')}</button></form>}</>}
              </li>); })}</ul>
          </Section>

          {(wetNeed || i.wet_attachment_id || party === 'QC') && i.status !== 'CANCELLED' && (
            <Section title={tx('Wet-signed form')} sub={wetNeed ? tx('Required for this record: after the digital result, the record does not close until the paper form signed by the parties is scanned and uploaded.') : tx('Not required for this record; can be uploaded for the archive if wanted.')}>
              <div className="space-y-3 text-[13px]">
                {wetFile ? <p><a href={`/api/file/${wetFile.id}`} target="_blank" className="text-gold">{wetFile.file_name}</a> <span className="text-muted">· {L.who[i.wet_signed_by] ?? ''} · {dt(i.wet_signed_at)}</span></p>
                  : i.status === 'AWAIT_WET' ? <p className="text-warn">{tx('Digital result')}{' '}{i.result}{' '}{tx('given; waiting for the wet-signed form.')}{' '}<a href={`/api/qaqc/print/${i.number}`} target="_blank" className="text-gold">{tx('Print the form →')}</a></p>
                  : wetNeed ? <p className="text-muted">{tx('The form printed after the result is signed and uploaded here.')}</p> : null}
                {['QC', 'CONSULTANT', 'CLIENT', 'THIRD'].includes(party) && (i.result || i.status === 'AWAIT_WET') && <WetUpload kind="INSP" id={i.id} label={wetFile ? tx('Upload new scan') : undefined} />}
                {party === 'QC' && (
                  <form action={setWetRequired} className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3"><input type="hidden" name="kind" value="INSP" /><input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={`${QC}/inspections/${i.number}`} />
                    <span className="text-[12px] text-muted">{tx('Quality:')}</span>
                    <select name="value" defaultValue={i.wet_sign_required === null ? '' : i.wet_sign_required ? '1' : '0'} className="input !w-auto !py-1.5 text-[12px]">
                      <option value="">{tx('Project setting')}</option><option value="1">{tx('Required for this record')}</option><option value="0">{tx('Not required for this record')}</option></select>
                    <button className="btn-ghost !py-1.5 text-[12px]">{tx('Apply')}</button></form>)}
              </div>
            </Section>)}

          {canSign && (
            <form action={recordResult.bind(null, i.number)}>
              <Section title={tx('{v0} decision', { v0: PARTY[party] ?? party })} sub={tx('You can see the checklist answers below. Your decision is recorded as a signature with your user name and timestamp.')}>
                <div className="space-y-3">
                  <div className="seg w-full">{[['A', tx('A · Approval')], ['B', tx('B · Approved with notes')], ['C', tx('C · Rejected')]].map(([v, l]) => (
                    <label key={v} className="flex flex-1 cursor-pointer justify-center"><input type="radio" name="result" value={v} required className="peer sr-only" /><span className="w-full rounded-md px-2 py-2 text-center text-[13px] text-muted peer-checked:bg-surface-2 peer-checked:font-semibold peer-checked:text-ink">{l}</span></label>))}</div>
                  <label className="block"><span className="label">{tx('Comment')}</span><textarea name="result_note" rows={2} className="input" placeholder={tx('Required for B and C: what should be corrected?')} /></label>
                  <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="open_ncr" className="h-4 w-4" />{' '}{tx('If C, open a nonconformance report (NCR)')}</label>
                  <button className="btn-gold">{tx('Sign')}</button>
                </div>
              </Section>
            </form>)}
          {open && !mine && !myRole && party !== 'QC' && <p className="text-[12px] text-muted">{tx('Your party (')}{PARTY[party] ?? party}{tx(') is not a signatory on this inspection; you can only view.')}</p>}

          {canFill ? (
            <form action={recordResult.bind(null, i.number)} className="space-y-4">
              <Section title={cl.data ? tx('Checklist · {code} v{version}', { code: cl.data.code, version: cl.data.version }) : tx('Result')} sub={cl.data?.name ?? tx('No checklist is linked to this request; only the result is entered.')} pad={false}>
                {items.length > 0 && (
                  <ol className="divide-y divide-border/60">{items.map((it, k) => {
                    const a = ans.find((x) => x.i === k);
                    return (
                      <li key={k} className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_260px]">
                        <div className="text-[14px]"><span className="me-2 text-muted">{k + 1}.</span>{it.t}{it.crit && <span className="ms-2 pill border-danger/50 text-danger">{tx('critical')}</span>}
                          <span className="block text-[11px] text-muted">{ITEM_KIND[it.k]}{it.k === 'number' ? ` · ${limits(it)}` : ''}</span></div>
                        <div className="space-y-1">
                          {it.k === 'check' ? (
                            <div className="seg w-full">{[['ok', tx('Conforming')], ['nok', tx('Not OK')], ['na', tx('N/A')]].map(([v, l]) => (
                              <label key={v} className="flex flex-1 cursor-pointer justify-center"><input type="radio" name={`a_${k}`} value={v} defaultChecked={(a?.v ?? 'ok') === v} className="peer sr-only" /><span className="w-full rounded-md px-2 py-1.5 text-center text-[13px] text-muted peer-checked:bg-surface-2 peer-checked:font-semibold peer-checked:text-ink">{l}</span></label>))}</div>
                          ) : it.k === 'number' ? <input name={`a_${k}`} defaultValue={amountInput(a?.v, 6)} inputMode="decimal" placeholder={limits(it)} className="input" />
                            : <input name={`a_${k}`} defaultValue={a?.v ?? ''} className="input" placeholder={it.k === 'photo' ? tx('Photo no / description') : ''} />}
                          <input name={`n_${k}`} defaultValue={a?.note ?? ''} placeholder={tx('Note (if nonconforming, what did you see?)')} className="input !py-1.5 text-[12px]" />
                        </div>
                      </li>);
                  })}</ol>)}
                <div className="grid gap-3 border-t border-border/70 p-4 sm:grid-cols-2">
                  <label className="block sm:col-span-2"><span className="label">{tx('Quality decision (signature)')}</span>
                    <div className="seg w-full">{[['', tx('Calculate from list')], ['A', tx('A · Approval')], ['B', tx('B · With notes')], ['C', tx('C · Rejected')]].map(([v, l]) => (
                      <label key={v} className="flex flex-1 cursor-pointer justify-center"><input type="radio" name="result" value={v} defaultChecked={v === ''} className="peer sr-only" /><span className="w-full rounded-md px-2 py-1.5 text-center text-[13px] text-muted peer-checked:bg-surface-2 peer-checked:font-semibold peer-checked:text-ink">{l}</span></label>))}</div></label>
                  <label className="block sm:col-span-2"><span className="label">{tx('Result note / consultant comment')}</span><textarea name="result_note" rows={2} className="input" /></label>
                  <label className="block"><span className="label">{tx('Inspected by (QC)')}</span><input name="inspector_name" defaultValue={displayName(profile)} className="input" /></label>
                  <p className="self-end text-[11px] text-muted">{tx('The consultant and employer sign with their own users; the notification is sent automatically.')}</p>
                  <div className="space-y-1.5 text-[13px] sm:col-span-2">
                    <label className="flex items-center gap-2"><input type="checkbox" name="auto_punch" defaultChecked className="h-4 w-4" />{' '}{tx('Open nonconforming items as punch (assigned to the company)')}</label>
                    <label className="flex items-center gap-2"><input type="checkbox" name="open_ncr" defaultChecked={items.some((x) => x.crit)} className="h-4 w-4" />{' '}{tx('If the result is finally C, open an NCR')}</label>
                    <label className="flex items-center gap-2 text-muted"><input type="checkbox" name="accept_critical" className="h-4 w-4" />{' '}{tx('Accept even if a critical item is nonconforming (write the reason in the note)')}</label>
                  </div>
                </div>
              </Section>
              <div className="flex justify-end"><button className="btn-gold">{tx('Save and sign as QC')}</button></div>
            </form>
          ) : (
            <Section title={cl.data ? tx('Checklist · {code}', { code: cl.data.code }) : tx('Result')} sub={i.result ? tx('{v0}/{v1} items nonconforming · {v2}{v3} · {v4}', { v0: i.items_failed, v1: i.items_total, v2: i.inspector_name ?? '', v3: i.consultant_name ? tx(' · consultant ') + i.consultant_name : '', v4: dt(i.inspected_at) }) : tx('{v0}/{v1} items nonconforming · Quality answers', { v0: i.items_failed, v1: i.items_total })} pad={false}>
              {items.length > 0 && <ol className="divide-y divide-border/60">{items.map((it, k) => {
                const a = ans.find((x) => x.i === k); const bad = itemFails(it, a);
                return <li key={k} className="flex items-start gap-3 px-4 py-2 text-[13px]"><span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${bad ? 'bg-danger' : bad === false ? 'bg-ok' : 'bg-muted'}`} />
                  <span className="flex-1">{it.t}{a?.note && <span className="block text-[12px] text-muted">{a.note}</span>}</span>
                  <span className={`shrink-0 ${bad ? 'text-danger' : 'text-muted'}`}>{a?.v === 'ok' ? tx('Conforming') : a?.v === 'nok' ? tx('Not OK') : a?.v === 'na' ? '—' : `${it.k === 'number' ? numberInput(a?.v) : a?.v ?? ''} ${it.u ?? ''}`}</span></li>;
              })}</ol>}
              {i.result_note && <p className="border-t border-border/70 px-4 py-3 text-[13px]">{i.result_note}</p>}
            </Section>)}

          {i.result === 'C' && i.status === 'INSPECTED' && (
            <Section title={tx('Re-inspection')} sub={tx('When the correction is complete a new request is opened for the same activity and location; this record closes.')}>
              <form action={reinspect.bind(null, i.number)} className="grid gap-3 sm:grid-cols-[1fr_140px_110px_auto] sm:items-end">
                <label className="block"><span className="label">{tx('What was corrected?')}</span><input name="description" className="input" /></label>
                <label className="block"><span className="label">{tx('Day')}</span><DateField name="planned_date" defaultValue={today()} className="input" /></label>
                <label className="block"><span className="label">{tx('Time of day')}</span><input type="time" name="planned_time" defaultValue="14:00" className="input" /></label>
                <button className="btn-gold">{tx('Request re-inspection')}</button>
              </form>
            </Section>)}

          {(pun.data ?? []).length > 0 && (
            <Section title={tx('Punch opened from this inspection')} pad={false}>
              <ul className="divide-y divide-border/60">{(pun.data ?? []).map((p: any) => (
                <li key={p.id}><Link href={`${QC}/punch?id=${p.number}`} className="flex items-center gap-3 px-4 py-2 text-[13px] hover:text-gold"><Cat c={p.category} /><span className="code">{p.number}</span><span className="flex-1 truncate">{p.title}</span><Pill tone={PUNCH_STATUS[p.status]?.tone}>{PUNCH_STATUS[p.status]?.l}</Pill></Link></li>))}</ul>
            </Section>)}
        </>}
        rail={<>
          <div className="card space-y-2 p-4">
            {i.status === 'DRAFT' && <form action={moveInspection.bind(null, i.number)} className="space-y-2"><input type="hidden" name="to" value="SUBMITTED" /><button className="btn-gold w-full">{tx('Send')}</button></form>}
            {i.status === 'DRAFT' && party === 'QC' && i.activity_id && (
              <form action={moveInspection.bind(null, i.number)} className="space-y-1"><input type="hidden" name="to" value="HOLD_REQUEST" />
                <input name="hold_override" placeholder={tx('Reason for hold point override')} className="input !py-1.5 text-[12px]" />
                <button className="w-full py-1 text-[12px] text-warn">{tx('Request override (Quality manager approves)')}</button></form>)}
            {i.status === 'SUBMITTED' && (
              <form action={moveInspection.bind(null, i.number)} className="space-y-2"><input type="hidden" name="to" value="SCHEDULED" />
                <div className="grid grid-cols-2 gap-2"><DateField name="planned_date" defaultValue={dayOf(i.planned_at)} className="input" /><input type="time" name="planned_time" defaultValue={i.planned_at ? fmtTime(i.planned_at) : '09:00'} className="input" /></div>
                <button className="btn-ghost w-full">{tx('Scheduled with consultant')}</button></form>)}
            <p className="text-[11px] text-muted">{tx('Your party:')}{' '}<b>{PARTY[party] ?? party}</b>{myRole ? ` · ${myRole === 'H' ? tx('signature required') : tx('witness')}` : ''}</p>
            {!i.ncr_id && i.result && i.result !== 'A' && <form action={ncrFromInspection.bind(null, i.number)}><button className="btn-ghost w-full">{tx('Raise NCR')}</button></form>}
            {['DRAFT', 'SUBMITTED', 'SCHEDULED'].includes(i.status) && <form action={moveInspection.bind(null, i.number)}><input type="hidden" name="to" value="CANCELLED" /><ConfirmButton title={tx('Cancel “{a}”?', { a: i.number })} message={tx('It stays in the list as cancelled.')} confirmLabel={tx('Yes, cancel it')} className="w-full py-1 text-[12px] text-muted hover:text-danger">{tx('Cancel request')}</ConfirmButton></form>}
            <a href={`/api/qaqc/print/${i.number}`} target="_blank" className="block text-center text-[12px] text-gold">{tx('Print (signature form)')}</a>
          </div>
          <Props title={tx('Properties')} rows={[
            [tx('Type / kind'), KIND[i.kind]?.l], [tx('Project'), L.pj[i.project_id]?.job_no], [tx('Subsystem'), L.sys[i.system_id]?.code], [tx('Company'), L.vn[i.vendor_id]],
            ['WPS', i.wps_code], [tx('Cost code'), i.cost_code], [tx('Requested by'), L.who[i.requested_by]], [tx('Sent off'), dt(i.submitted_at)],
            [tx('Drawing'), rev.data ? <Link href={`/app/dcc/documents/${rev.data.document?.id}`} className="text-gold">{rev.data.document?.number} rev {rev.data.rev}</Link> : null],
            [tx('Order'), pol.data ? <Link href={`/app/orders/${pol.data.po?.id}`} className="text-gold">{pol.data.po?.number} · {Number(pol.data.item_no)}</Link> : null],
            [tx('Qty'), i.qty ? `${Number(i.qty)} ${i.unit ?? ''}` : null],
            ['NCR', ncr.data ? <Link href={`/app/site/ncr/${ncr.data.id}`} className="text-danger">{ncr.data.number}</Link> : null],
          ]} />
          {(chain.data ?? []).length > 1 && (
            <div className="card p-4"><p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx('Inspection chain')}</p>
              <Timeline items={(chain.data ?? []).map((c: any) => ({ when: dt(c.planned_at), who: tx('Inspection #{n}', { n: c.attempt }), text: <Link href={`${QC}/inspections/${c.number}`} className={c.number === i.number ? 'font-semibold' : 'hover:text-gold'}>{c.number} · {c.result ? RESULT[c.result].l : INSP_STATUS[c.status]?.l}</Link>, tone: c.result === 'C' ? 'danger' : c.result ? 'ok' : 'gold' }))} />
            </div>)}
          {i.description && <div className="card p-4 text-[13px]"><p className="label">{tx('Description')}</p><p className="whitespace-pre-wrap">{i.description}</p></div>}
        </>}
      />
    </div>
  );
}
