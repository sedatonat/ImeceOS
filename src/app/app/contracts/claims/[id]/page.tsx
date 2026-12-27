import Link from 'next/link';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import { PageHead } from '@/components/Shell';
import { DetailLayout, Empty, Field, Pill, Props, Section, StatusMark, Stepper, type Step } from '@/components/ui';
import { fmtDay, fmtNum } from '@/lib/format';
import { CLAIM_STATUS, EVIDENCE, FORMS, LETTER_NAME, lossOf, STEP_NAME, type Stage } from '@/lib/claims';
import { leftOf } from '@/lib/claims-server';
import { loadClaimFile } from '@/lib/claim-file';
import { ORIGIN_TR } from '@/lib/finance';
import { numberInput } from '@/lib/number';
import { tx, uiLang } from '@/lib/tx';
import { addDaysAsEvidence, addEvidence, draftLetter, removeEvidence, saveClaim, setResult, stampStep } from '../../actions';
import { Left, PeopleSelect } from '../../parts';
import DayPicker from './DayPicker';

const STATE: Record<Stage['state'], Step['state']> = { done: 'done', late: 'bad', current: 'current', todo: 'todo', bad: 'bad' };

/** The file of one claim: where it stands, the one thing to do now, what the site recorded, and the evidence. */
export default async function ClaimFile(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase, org, today, c, from, to, stages, evidence, letters, site, sum, contract, money, people, project, terms } = await loadClaimFile(params.id);
  const { data: can } = await supabase.rpc('has_perm', { p_org: org, p_key: 'contracts.claims.change' });
  const step = c.step, left = leftOf(c.due, today), draft = letters.find((l) => l.dc_mail?.status === 'draft' && l.purpose === step), sent = letters.filter((l) => l.dc_mail?.status === 'sent');
  const steps: Step[] = stages.map((s) => ({ label: s.label, state: STATE[s.state], sub: s.on ? fmtDay(s.on) : s.due ? tx('by {d}', { d: fmtDay(s.due) }) : undefined }));
  const id = <input type="hidden" name="id" value={c.id} />;
  return (
    <div>
      <PageHead title={c.title} back={{ href: '/app/contracts/claims', label: tx('Claims') }} kicker={c.number} status={<StatusMark s={c.claim_status === 'agreed' ? 'approved' : c.claim_status === 'none' ? 'open' : c.claim_status} label={CLAIM_STATUS[c.claim_status]} />}
        meta={<><span>{project ? `${project.job_no} · ${project.name}` : '—'}</span><span>{ORIGIN_TR[c.origin]}{c.origin_ref ? ` · ${c.origin_ref}` : ''}</span></>}>
        <Link href={`/app/contracts/claims/${c.id}/print`} className="btn-ghost">{tx('Print the file')}</Link>
        <Link href={`/app/cost/changes/${c.id}`} className="btn-ghost">{tx('Cost side')}</Link>
      </PageHead>
      <div className="border-b border-border px-4 py-4 sm:px-6"><Stepper steps={steps} /></div>
      <DetailLayout main={<>
        <section className="card ink p-5">
          <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
            <div className="min-w-[240px] flex-1">
              <p className="text-[12px] text-muted">{tx('What to do now')}</p>
              <p className="mt-1 text-[22px] font-semibold leading-tight">{step ? STEP_NAME[step] : CLAIM_STATUS[c.claim_status]}</p>
              {step && <p className="mt-2 text-[13px] text-muted">{c.due ? lossOf({ kind: 'claim', step }, c.form) : step === 'answer' ? tx('Enter the date the claim was sent, so that their time can be followed.') : tx('Enter the day we became aware below; the clock starts there.')}</p>}
              {!step && c.answer && <p className="mt-2 text-[13px]">“{c.answer}”</p>}
            </div>
            {step && c.due && <div className="sm:text-end"><p className={`text-[34px] font-semibold leading-none tabular-nums ${left! < 0 ? 'text-danger' : left! <= 7 ? 'text-warn' : ''}`}>{Math.abs(left!)}</p><p className="text-[12px] text-muted">{left! < 0 ? tx('days late') : tx('days left')} · {fmtDay(c.due)}</p></div>}
          </div>
          {can && step && step !== 'answer' && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {draft ? <Link href={`/app/dcc/mail/new?draft=${draft.mail_id}`} className="btn-gold">{tx('Continue the draft letter')}</Link> : (
                <form action={draftLetter} className="flex flex-wrap items-center gap-2">{id}<input type="hidden" name="purpose" value={step} />
                  <button className="btn-gold">{tx('Prepare the letter')}</button>
                  <select name="lang" defaultValue={uiLang()} aria-label={tx('Language of the letter')} className="input !w-32"><option value="tr">Türkçe</option><option value="en">English</option></select></form>)}
              <details className="min-w-0 flex-1"><summary className="cursor-pointer text-[13px] text-muted hover:text-ink">{tx('It was sent another way')}</summary>
                <form action={stampStep} className="mt-2 flex flex-wrap items-center gap-2">{id}<input type="hidden" name="step" value={step} /><DateField name="on" required defaultValue={today} className="input !w-40" /><input name="ref" className="input !w-64" placeholder={tx('Letter number and how it was sent')} /><button className="btn-ghost">{tx('Save')}</button></form></details>
            </div>)}
          {can && step === 'answer' && (
            <details className="mt-4" open={!c.submitted_on}><summary className="cursor-pointer text-[13px] text-muted hover:text-ink">{c.submitted_on ? tx('Their answer has come') : tx('Enter the date the claim was sent')}</summary>
              {c.submitted_on ? (
                <form action={stampStep} className="mt-2 grid gap-2 sm:grid-cols-[160px_1fr_auto]">{id}<input type="hidden" name="step" value="answer" /><DateField name="on" required defaultValue={today} /><input name="answer" className="input" placeholder={tx('What they say, in one sentence')} /><button className="btn-gold">{tx('Save')}</button></form>
              ) : <form action={stampStep} className="mt-2 flex flex-wrap gap-2">{id}<input type="hidden" name="step" value="detail" /><DateField name="on" required className="input !w-40" /><input name="ref" className="input !w-64" placeholder={tx('Letter number and how it was sent')} /><button className="btn-gold">{tx('Save')}</button></form>}
            </details>)}
        </section>

        <Section title={tx('What the site recorded')} sub={tx('{a} to {b} · read from the daily reports, crews and machine hours', { a: fmtDay(from), b: fmtDay(to) })}>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[[tx('Hours stopped'), fmtNum(sum.hours, 0)], [tx('Working days lost'), fmtNum(sum.lost, 1)], [tx('Man-hours that waited'), fmtNum(sum.manHours, 0)], [tx('Machine hours that waited'), fmtNum(sum.standby, 0)]].map(([l, v]) => <div key={l} className="rounded-xl border border-border px-3 py-2"><p className="text-[11px] text-muted">{l}</p><p className="text-[20px] font-semibold tabular-nums">{v}</p></div>)}
          </div>
          {sum.missing > 0 && <p className="mb-3 text-[12px] text-warn">{tx('{n} days have no daily report. A day without a record is hard to claim.', { n: sum.missing })}</p>}
          <DayPicker id={c.id} days={site} have={evidence.filter((e) => e.kind === 'daily_report' && e.ref_id).map((e) => e.ref_id!)} can={!!can} action={addDaysAsEvidence} />
        </Section>

        <Section title={tx('Evidence in the file')} sub={tx('In the order it happened; the letter and the printed file list these')} n={evidence.length} pad={false}>
          {evidence.length ? <ul className="max-h-[360px] divide-y divide-border/60 overflow-auto">{evidence.map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-4 py-2 text-[13px]"><span className="w-20 shrink-0 tabular-nums text-muted">{fmtDay(e.happened_on)}</span><Pill tone="muted" dot={false}>{EVIDENCE[e.kind]}</Pill><span className="min-w-0 flex-1 truncate" title={e.label}>{e.label}</span>
              {can && <form action={removeEvidence}><input type="hidden" name="evidence_id" value={e.id} /><button className="text-[12px] text-muted hover:text-danger">{tx('Take out')}</button></form>}</li>))}</ul>
            : <Empty compact title={tx('No evidence yet')} text={tx('Tick days above, or name a paper below. Claims without records from the day itself are the ones that get cut.')} />}
          {can && <form action={addEvidence} className="grid gap-2 border-t border-border bg-surface-2/40 px-4 py-3 sm:grid-cols-[150px_160px_1fr_auto]">{id}<select name="kind" defaultValue="photo" aria-label={tx('Kind')} className="input">{Object.entries(EVIDENCE).filter(([k]) => k !== 'daily_report').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><DateField name="happened_on" /><input name="label" required maxLength={300} className="input" placeholder={tx('What it shows and where it is kept')} /><button className="btn-ghost">{tx('Add')}</button></form>}
        </Section>

        <Section title={tx('Files')}><Files supabase={supabase} type="ct_claim" id={c.id} back={`/app/contracts/claims/${c.id}`} can={!!can} /></Section>
      </>} rail={<>
        <div className="card p-4">
          <p className="mb-3 text-[13px] font-semibold">{tx('The story')}</p>
          <form action={saveClaim} className="grid gap-3">{id}
            <Field label={tx('Day we became aware')}><DateField name="aware_date" defaultValue={c.aware_date ?? ''} disabled={!can} /></Field>
            <Field label={tx('What happened')} hint={tx('Cause, effect and why it is not ours. It goes into the letters as it is.')}><textarea name="facts" rows={7} defaultValue={c.facts ?? c.description ?? ''} disabled={!can} className="input" /></Field>
            <Field label={tx('Contract clause')}><input name="clause" defaultValue={c.clause ?? ''} disabled={!can} className="input" /></Field>
            <Field label={tx('Extra time asked (days)')} hint={sum.lost ? tx('Site record: {n} working days', { n: fmtNum(sum.lost, 1) }) : undefined}><input name="eot_days" inputMode="numeric" defaultValue={numberInput(c.eot_days ?? 0)} disabled={!can} className="input" /></Field>
            <Field label={tx('In charge')}><PeopleSelect name="owner_id" list={people.list} value={c.owner_id} none={people.name(c.created_by)} /></Field>
            <div className="grid grid-cols-2 gap-2"><Field label={tx('Effect began')}><DateField name="started_on" defaultValue={c.started_on ?? ''} disabled={!can} /></Field><Field label={tx('Effect ended')}><DateField name="effects_end_on" defaultValue={c.effects_end_on ?? ''} disabled={!can} /></Field></div>
            <label className="flex items-start gap-2 text-[13px]"><input type="checkbox" name="continuing" defaultChecked={c.continuing} disabled={!can} className="mt-0.5" />{tx('The effect goes on: remind us of a monthly update')}</label>
            {can && <button className="btn-gold">{tx('Save')}</button>}
          </form>
        </div>
        <Props title={tx('Time limits of this contract')} rows={[[tx('Contract'), contract ? `${contract.number} · ${contract.client_name ?? ''}` : '—'], [tx('Form'), FORMS[c.form]], [tx('Our notice'), tx('{n} days', { n: c.notice_days })], [tx('Detailed claim'), c.claim_days ? tx('{n} days', { n: c.claim_days }) : tx('No separate limit')], [tx('Their answer'), c.answer_days ? tx('{n} days', { n: c.answer_days }) : tx('No separate limit')], ['', <Link key="t" href={`/app/contracts/terms${terms ? `?id=${terms.contract_id}` : ''}`} className="text-gold hover:underline">{terms ? tx('Open the terms') : tx('Terms are not entered; usual limits are used')}</Link>]]} />
        <Props title={tx('Asked and granted')} rows={[[tx('Time'), `${tx('{n} days', { n: c.eot_days ?? 0 })} / ${tx('{n} days', { n: c.eot_granted_days ?? 0 })}`], [tx('Money'), money?.asked ? `${fmtNum(money.asked, 0)} / ${fmtNum(money.agreed, 0)} ${money.currency}` : '—']]} />
        {can && c.claim_status !== 'none' && (
          <div className="card p-4"><p className="mb-3 text-[13px] font-semibold">{tx('Result')}</p>
            <form action={setResult} className="grid gap-2">{id}<select name="claim_status" defaultValue={c.claim_status} aria-label={tx('Result')} className="input">{Object.entries(CLAIM_STATUS).filter(([k]) => k !== 'none').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><Field label={tx('Days granted')}><input name="eot_granted_days" inputMode="numeric" defaultValue={numberInput(c.eot_granted_days ?? 0)} className="input" /></Field><button className="btn-ghost">{tx('Save')}</button></form></div>)}
        <div className="card p-4"><p className="mb-2 text-[13px] font-semibold">{tx('Letters')}</p>
          {letters.length ? <ul className="space-y-2 text-[13px]">{letters.map((l) => <li key={l.mail_id}><Link href={l.dc_mail?.status === 'draft' ? `/app/dcc/mail/new?draft=${l.mail_id}` : `/app/dcc/mail/${l.mail_id}`} className="hover:text-gold">{LETTER_NAME[l.purpose]}</Link><span className="block text-[11px] text-muted">{l.dc_mail ? l.dc_mail.status === 'draft' ? tx('Draft, not sent') : `${l.dc_mail.number} · ${fmtDay(l.dc_mail.sent_at)}` : tx('Not visible to you')}</span></li>)}</ul>
            : <p className="text-[12px] text-muted">{tx('No letters written from this file.')}</p>}
          {!!sent.length && <p className="mt-2 text-[11px] text-muted">{tx('A sent letter stops the clock by itself.')}</p>}</div>
      </>} />
    </div>
  );
}
