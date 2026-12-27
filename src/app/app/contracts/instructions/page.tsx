import Link from 'next/link';
import { CircleCheck, Hourglass, PenLine, Scale } from 'lucide-react';
import DateField from '@/components/DateField';
import ConfirmButton from '@/components/ConfirmButton';
import Files from '@/components/Files';
import { Empty, Field, Pill, Props, SidePanel, Stat, StatGrid, StatusTabs, type Tone } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import { GIVEN_BY, INSTRUCTION_STATUS, lossOf } from '@/lib/claims';
import { leftOf, loadPeople, loadProjectNames, loadTerms } from '@/lib/claims-server';
import { fetchAll } from '@/lib/fetch-all';
import { todayIst } from '@/lib/day';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx, uiLang } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { draftLetter, instructionToEvent, saveInstruction, setInstruction } from '../actions';
import { Left, ProjectPick, ProjectSelect } from '../parts';

const TONE: Record<string, Tone> = { open: 'warn', sent: 'gold', accepted: 'ok', rejected: 'danger', cancelled: 'muted' };

/** Instructions given by word of mouth: written down in a minute, confirmed by letter in time, turned into a change event when they cost something. */
export default async function Instructions(props: { searchParams: Promise<{ all?: string; p?: string; tab?: string; id?: string; new?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const today = todayIst(), { data: org } = await supabase.rpc('current_org');
  const [{ data }, projects, people, terms, { data: canAdd }, { data: can }] = await Promise.all([
    fetchAll<any>(() => { const q = supabase.from('ct_instructions').select('*, fin_change_events(number, title), ct_letters(mail_id, dc_mail(number, status, sent_at))'); return searchParams.p ? q.eq('project_id', searchParams.p) : q; }),
    loadProjectNames(supabase), loadPeople(supabase), loadTerms(supabase),
    supabase.rpc('has_perm', { p_org: org, p_key: 'contracts.instructions.create' }), supabase.rpc('has_perm', { p_org: org, p_key: 'contracts.instructions.change' }),
  ]);
  const tab = searchParams.tab ?? 'open', qs = (o: Record<string, string | undefined>) => { const u = new URLSearchParams(); Object.entries({ p: searchParams.p, tab: searchParams.tab, ...o }).forEach(([k, v]) => v && u.set(k, v)); return `/app/contracts/instructions?${u}`; };
  const due = (i: any): string | null => (i.status === 'open' ? i.confirm_due : i.status === 'sent' ? i.silence_due : null);
  const of = (s: string) => data.filter((i) => i.status === s), late = of('open').filter((i) => i.confirm_due < today), costly = data.filter((i) => (i.affects_cost || i.affects_time) && !i.event_id && i.status !== 'cancelled' && i.status !== 'rejected');
  const rows = (tab === 'all' ? data : tab === 'costly' ? costly : tab === 'done' ? data.filter((i) => ['accepted', 'rejected', 'cancelled'].includes(i.status)) : of(tab)).sort((a, b) => (due(a) ?? '9999').localeCompare(due(b) ?? '9999') || b.given_on.localeCompare(a.given_on));
  const sel = data.find((i) => i.id === searchParams.id), t = sel && terms.of(sel.project_id), mail = sel?.ct_letters?.[0], editable = sel && (can || (sel.created_by === user.id && sel.status === 'open'));
  const [{ data: tickets }, { data: canTicket }] = sel ? await Promise.all([supabase.from('st_tickets').select('id, number').eq('instruction_id', sel.id).order('number'), supabase.rpc('has_perm', { p_org: org, p_key: 'saha.tickets.create' })]) : [{ data: null }, { data: false }];
  const Form = ({ i }: { i?: any }) => (
    <form action={saveInstruction} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{i && <input type="hidden" name="id" value={i.id} />}
      <Field label={tx('Project')} required wide><ProjectSelect list={projects.list} value={i?.project_id ?? searchParams.p} required /></Field>
      <Field label={tx('Who gave it')} required><input name="given_by" required maxLength={160} defaultValue={i?.given_by ?? ''} className="input" placeholder={tx('Name and duty')} /></Field>
      <Field label={tx('From which side')}><select name="given_role" defaultValue={i?.given_role ?? 'consultant'} className="input">{Object.entries(GIVEN_BY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label={tx('Day')} required><DateField name="given_on" required defaultValue={i?.given_on ?? today} /></Field>
      <Field label={tx('Where')}><input name="place" maxLength={200} defaultValue={i?.place ?? ''} className="input" /></Field>
      <Field label={tx('What was asked, in their words')} required wide><textarea name="instruction" required rows={5} defaultValue={i?.instruction ?? ''} className="input" /></Field>
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="affects_cost" defaultChecked={i?.affects_cost} />{tx('It costs money')}</label>
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="affects_time" defaultChecked={i?.affects_time} />{tx('It costs time')}</label>
      <button className="btn-gold sm:col-span-2">{tx('Save')}</button>
    </form>);
  return (
    <div>
      <PageTitle title={tx('Verbal instructions')} sub={tx('“Move that wall” costs money only when it is in writing. Record it, confirm it by letter, then claim it.')}>
        <ProjectPick list={projects.list} cur={searchParams.p} keep={{ tab: searchParams.tab }} />
        {canAdd && <Link href={qs({ new: '1' })} scroll={false} className="btn-gold">{tx('Record an instruction')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Not in writing')} value={of('open').length} tone={of('open').length ? 'warn' : 'ok'} icon={PenLine} href={qs({ tab: 'open' })} sub={tx('{n} past their day', { n: late.length })} />
          <Stat label={tx('Waiting for their answer')} value={of('sent').length} icon={Hourglass} href={qs({ tab: 'sent' })} sub={tx('Letter sent')} />
          <Stat label={tx('Costs money or time, no claim yet')} value={costly.length} tone={costly.length ? 'danger' : 'ok'} icon={Scale} href={qs({ tab: 'costly' })} sub={tx('Work we may be doing for free')} />
          <Stat label={tx('Confirmed')} value={of('accepted').length} tone="ok" icon={CircleCheck} href={qs({ tab: 'done' })} sub={tx('{n} withdrawn', { n: of('rejected').length })} />
        </StatGrid>
        <StatusTabs cur={tab} href={(k) => qs({ tab: k })} tabs={[{ k: 'open', l: tx('Not in writing'), n: of('open').length }, { k: 'sent', l: tx('Waiting for their answer'), n: of('sent').length }, { k: 'costly', l: tx('No claim yet'), n: costly.length }, { k: 'done', l: tx('Ended') }, { k: 'all', l: tx('Everything'), n: data.length }]} />
        <div className="card overflow-x-auto"><table className="tbl min-w-full">
          <thead><tr><th>{tx('Instruction')}</th><th>{tx('Given by')}</th><th>{tx('Effect')}</th><th>{tx('Time')}</th><th>{tx('Status')}</th><th>{tx('Claim')}</th></tr></thead>
          <tbody>{firstRows(rows, searchParams).map((i) => { const p = projects.of(i.project_id); return (
            <tr key={i.id}>
              <td className="min-w-[260px]"><Link href={qs({ id: i.id })} scroll={false} className="line-clamp-2 font-medium hover:text-gold">{i.instruction}</Link><span className="block text-[11px] text-muted">{i.number} · {fmtDay(i.given_on)}{p ? ` · ${p.job_no} · ${p.name}` : ''}</span></td>
              <td className="text-[13px]">{i.given_by}<span className="block text-[11px] text-muted">{GIVEN_BY[i.given_role]}</span></td>
              <td className="text-[13px]">{[i.affects_cost && tx('money'), i.affects_time && tx('time')].filter(Boolean).join(' + ') || '—'}</td>
              <td className="whitespace-nowrap">{due(i) ? <><Left days={leftOf(due(i), today)} /><span className="mt-0.5 block text-[11px] text-muted">{fmtDay(due(i))}</span></> : '—'}</td>
              <td><Pill tone={TONE[i.status]}>{INSTRUCTION_STATUS[i.status]}</Pill></td>
              <td className="text-[13px]">{i.event_id ? <Link href={`/app/contracts/claims/${i.event_id}`} className="text-gold hover:underline">{i.fin_change_events?.number}</Link> : i.affects_cost || i.affects_time ? <span className="text-danger">{tx('None')}</span> : '—'}</td>
            </tr>); })}</tbody>
        </table><MoreRows of={rows.length} />{!rows.length && <Empty title={tx('Nothing here')} text={tab === 'open' ? tx('Every instruction is in writing.') : undefined} />}</div>
      </div>
      {searchParams.new && canAdd && <SidePanel title={tx('Record an instruction')} sub={tx('Five fields now save a dispute later. It can also be recorded from the phone on site.')} close={qs({ new: undefined })}><Form /></SidePanel>}
      {sel && (
        <SidePanel wide title={sel.number} sub={<>{projects.of(sel.project_id)?.job_no} · {projects.of(sel.project_id)?.name}</>} close={qs({ id: undefined })} actions={<Pill tone={TONE[sel.status]}>{INSTRUCTION_STATUS[sel.status]}</Pill>}>
          <div className="space-y-4">
            <blockquote className="rounded-xl border-s-4 border-gold bg-surface-2/60 px-4 py-3 text-[14px]">“{sel.instruction}”<footer className="mt-2 text-[12px] text-muted">{sel.given_by} · {fmtDay(sel.given_on)}{sel.place ? ` · ${sel.place}` : ''}</footer></blockquote>
            {sel.status === 'open' && (
              <section className="card ink p-4"><p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">{tx('Put it in writing')}<Left days={leftOf(sel.confirm_due, today)} /></p><p className="mt-1 text-[12px] text-muted">{lossOf({ kind: 'instruction', step: 'confirm' })}</p>
                {can && <div className="mt-3 flex flex-wrap items-center gap-2">
                  {mail?.dc_mail?.status === 'draft' ? <Link href={`/app/dcc/mail/new?draft=${mail.mail_id}`} className="btn-gold">{tx('Continue the draft letter')}</Link>
                    : <form action={draftLetter} className="flex flex-wrap items-center gap-2"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="purpose" value="confirm" /><button className="btn-gold">{tx('Prepare the letter')}</button><select name="lang" defaultValue={uiLang()} aria-label={tx('Language of the letter')} className="input !w-32"><option value="tr">Türkçe</option><option value="en">English</option></select></form>}
                  <details><summary className="cursor-pointer text-[13px] text-muted hover:text-ink">{tx('It was sent another way')}</summary><form action={setInstruction} className="mt-2 flex gap-2"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="status" value="sent" /><DateField name="on" required defaultValue={today} className="input !w-40" /><button className="btn-ghost">{tx('Save')}</button></form></details></div>}</section>)}
            {sel.status === 'sent' && (
              <section className="card ink p-4"><p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">{tx('Wait for their answer')}{sel.silence_due && <Left days={leftOf(sel.silence_due, today)} />}</p><p className="mt-1 text-[12px] text-muted">{sel.silence_due ? lossOf({ kind: 'instruction', step: 'silence' }, t?.form, t?.silence_means) : tx('The contract gives no meaning to silence: ask again if they do not answer.')}</p>
                {can && <form action={setInstruction} className="mt-3 grid gap-2 sm:grid-cols-[150px_1fr]"><input type="hidden" name="id" value={sel.id} /><DateField name="on" required defaultValue={today} /><input name="answer_note" className="input" placeholder={tx('What they say, in one sentence')} /><span className="flex gap-2 sm:col-span-2"><button name="status" value="accepted" className="btn-gold">{tx('They confirmed it')}</button><button name="status" value="rejected" className="btn-ghost">{tx('They withdrew it')}</button></span></form>}</section>)}
            {!sel.event_id && (sel.affects_cost || sel.affects_time) && sel.status !== 'cancelled' && sel.status !== 'rejected' && can && (
              <section className="rounded-xl border border-danger/40 bg-danger/5 p-4"><p className="text-[14px] font-semibold">{tx('It costs something but there is no claim')}</p><p className="mt-1 text-[12px] text-muted">{tx('Opens a change event with this text; the notice period runs from the day of the instruction.')}</p><form action={instructionToEvent} className="mt-3"><input type="hidden" name="id" value={sel.id} /><button className="btn-gold">{tx('Open the claim')}</button></form></section>)}
            <Props rows={[[tx('Written down by'), people.name(sel.received_by)], [tx('To be in writing by'), fmtDay(sel.confirm_due)], [tx('Our letter'), sel.confirmed_on ? <>{fmtDay(sel.confirmed_on)}{mail?.dc_mail?.status === 'sent' && <Link href={`/app/dcc/mail/${mail.mail_id}`} className="ms-2 text-gold hover:underline">{mail.dc_mail.number}</Link>}</> : '—'], [tx('Their answer'), sel.answered_on ? `${fmtDay(sel.answered_on)}${sel.answer_note ? ` · ${sel.answer_note}` : ''}` : '—'], [tx('Claim'), sel.event_id ? <Link key="e" href={`/app/contracts/claims/${sel.event_id}`} className="text-gold hover:underline">{sel.fin_change_events?.number} · {sel.fin_change_events?.title}</Link> : '—'],
              [tx('Extra-work ticket'), <span key="t" className="flex flex-wrap gap-x-3 gap-y-1">{(tickets ?? []).map((k: any) => <Link key={k.id} href={`/app/site/extra?id=${k.id}&tab=all`} className="text-gold hover:underline">{k.number}</Link>)}
                {canTicket && !['rejected', 'cancelled'].includes(sel.status) ? <Link href={`/app/site/extra?new=1&from=${sel.id}`} className="text-gold hover:underline">{tx('Write a ticket')}</Link> : !tickets?.length && '—'}</span>]]} />
            <div className="card p-4"><p className="mb-2 text-[13px] font-semibold">{tx('Files')}</p><Files supabase={supabase} type="ct_instruction" id={sel.id} back="/app/contracts/instructions" can={!!canAdd} /></div>
            {editable && sel.status === 'open' && <details className="card p-4"><summary className="cursor-pointer text-[13px] font-semibold">{tx('Correct the record')}</summary><div className="mt-3"><Form i={sel} /></div>
              <form action={setInstruction} className="mt-3"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="status" value="cancelled" /><ConfirmButton title={tx('Cancel this record?')} message={tx('It stays in the list as cancelled; nothing is deleted.')}>{tx('Cancel the record')}</ConfirmButton></form></details>}
          </div>
        </SidePanel>)}
    </div>
  );
}
