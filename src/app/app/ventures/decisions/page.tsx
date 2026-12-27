import Link from 'next/link';
import { CalendarClock, Hourglass, MessageCircleQuestion, Vote as VoteIcon } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import CopyText from '@/components/CopyText';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import Files from '@/components/Files';
import { Empty, Field, Pill, Props, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { addDays } from '@/lib/claims';
import { todayIst } from '@/lib/day';
import { amountInput, fmtDay, fmtNum } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { askedOf, byNeed, MATTER_NAME, MATTER_TONE, needsAll, nextOf, type Answer, type Asked, type Matter, type Venture } from '@/lib/ventures';
import { loadMatters, loadVentures } from '@/lib/ventures-server';
import { PageTitle } from '../../supply-chain/PageTitle';
import { answerMatter, dropMatter, endMatter, saveMatter, silenceMatter } from '../actions';
import { money, NoSight, Until, VenturePick } from '../parts';
import { only } from '@/lib/only';

type SP = { all?: string; v?: string; t?: string; id?: string; new?: string; edit?: string };

/** Decisions that no partner may take alone: who has answered, whose answer is missing, and until when it can wait. */
export default async function Decisions(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), rights = await loadRights(supabase, 'ventures'), head = { title: tx('Decisions of the partners'), sub: tx('What needs the yes of every partner, whose answer is missing, and until when it can wait') };
  if (!rights.has('ventures.records.view')) return <div><PageTitle {...head} /><div className="p-4 sm:p-6"><NoSight /></div></div>;
  const [vs, { matters, votes }] = await Promise.all([loadVentures(supabase), loadMatters(supabase)]), can = rights.has('ventures.decisions.change');
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ v: sp.v, t: sp.t, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/ventures/decisions${q ? `?${q}` : ''}`; };
  const of = (id: string) => vs.list.find((v) => v.id === id)!, live = vs.list.filter((v) => !v.closed_on), all = matters.map((m) => askedOf(m, of(m.venture_id), vs.of(m.venture_id), votes, today)), mine = all.filter((a) => !sp.v || a.m.venture_id === sp.v);
  const open = mine.filter((a) => a.m.state === 'open').sort(byNeed), settled = mine.filter((a) => a.m.state !== 'open').sort((a, b) => (b.m.settled_on ?? '').localeCompare(a.m.settled_on ?? '') || b.m.number.localeCompare(a.m.number)), tab = sp.t === 'settled' ? 'settled' : '', rows = tab ? settled : open;
  const late = open.filter((a) => a.late), ours = open.filter((a) => a.waits.some((p) => p.ours)), year = settled.filter((a) => a.m.settled_on! >= addDays(today, -365) && a.m.state !== 'dropped'), took = year.length ? year.reduce((s, a) => s + a.age, 0) / year.length : null, sel = all.find((a) => a.m.id === sp.id);
  const Mark = ({ a, state }: { a: Answer; state: Matter['state'] }) => <li className={a.vote?.vote === 'no' ? 'text-danger' : a.vote ? 'text-muted' : ''}>{a.p.ours ? tx('We') : a.p.name}: {a.vote ? (a.vote.vote === 'yes' ? (a.vote.silent ? tx('yes, by silence') : tx('yes')) : tx('no')) : state === 'open' ? tx('waits') : tx('no answer')}</li>;
  return (
    <div>
      <PageTitle {...head}>
        {vs.list.length > 1 && <VenturePick list={vs.list} cur={sp.v} keep={{ t: sp.t }} />}
        {can && live.length > 0 && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Ask for a decision')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!vs.list.length ? <div className="card"><Empty icon={VoteIcon} title={tx('No venture is entered')} text={tx('Enter the partners and their shares first.')} action={<Link href="/app/ventures" className="btn-ghost">{tx('Where do the partners stand?')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('Waits for an answer')} value={open.length} icon={MessageCircleQuestion} tone={open.length ? 'warn' : 'ok'} sub={open.length ? tx('longest: {n} days', { n: Math.max(...open.map((a) => a.age)) }) : tx('everything is settled')} />
            <Stat label={tx('The work already waits for it')} value={late.length} icon={CalendarClock} tone={late.length ? 'danger' : 'ok'} sub={late.length ? late[0].m.title : tx('no day has passed')} />
            <Stat label={tx('Our own answer is missing')} value={ours.length} icon={VoteIcon} tone={ours.length ? 'warn' : 'ok'} sub={ours.length ? ours[0].m.title : tx('we have answered everything')} />
            <Stat label={tx('Time to a decision')} value={took === null ? '—' : tx('{n} days', { n: fmtNum(took, 1) })} icon={Hourglass} sub={tx('average of the last year, {n} decisions', { n: year.length })} />
          </StatGrid>
          <section className="card overflow-hidden">
            <StatusTabs cur={tab} href={(k) => url({ t: k || undefined })} tabs={[{ k: '', l: tx('Waits for an answer'), n: open.length, tone: late.length ? 'danger' : undefined }, { k: 'settled', l: tx('Decided'), n: settled.length }]} />
            {rows.length ? <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('What has to be decided')}</th><th className="hidden lg:table-cell">{tx('Venture')}</th><th className="hidden text-end md:table-cell">{tx('Amount')}</th><th className="hidden sm:table-cell">{tx('Answers')}</th><th>{tab ? tx('Decided') : tx('Needed by')}</th></tr></thead>
              <tbody>{firstRows(rows, sp).map((a) => { const v = of(a.m.venture_id); return <tr key={a.m.id} className={`group ${sel?.m.id === a.m.id ? 'bg-gold/10' : ''}`}><td><Link href={url({ id: a.m.id })} scroll={false} className="block"><span className="block font-medium group-hover:text-gold">{a.m.title}</span><span className={`block text-[12px] ${a.late ? 'text-danger' : 'text-muted'}`}>{tab ? a.m.result ?? a.m.number : nextOf(a)}</span></Link></td>
                <td className="hidden text-[13px] text-muted lg:table-cell">{v.name}<span className="block text-[11px]">{a.m.number}</span></td><td className="hidden whitespace-nowrap text-end text-[13px] tabular-nums md:table-cell">{a.m.amount !== null ? money(a.m.amount, v.currency) : '—'}</td>
                <td className="hidden sm:table-cell"><ul className="space-y-0.5 text-[12px]">{a.answers.map((x) => <Mark key={x.p.id} a={x} state={a.m.state} />)}</ul></td>
                <td className="whitespace-nowrap text-[13px]">{tab ? <><Pill tone={MATTER_TONE[a.m.state]}>{MATTER_NAME[a.m.state]}</Pill><span className="mt-0.5 block text-[11px] text-muted">{fmtDay(a.m.settled_on)}</span></> : a.m.needed_on ? <Until on={a.m.needed_on} today={today} soon={7} /> : <span className="text-muted">{tx('no day is set')}</span>}</td></tr>; })}</tbody></table><MoreRows of={rows.length} /></div>
              : <Empty compact icon={VoteIcon} title={tab ? tx('Nothing is settled yet') : tx('No decision waits')} />}
          </section>
        </>}
      </div>
      {can && sp.new ? <MatterForm /> : sel ? (sp.edit && can && sel.m.state === 'open' ? <MatterForm a={sel} /> : <Panel a={sel} v={of(sel.m.venture_id)} />) : null}
    </div>);

  function MatterForm({ a }: { a?: Asked }) {
    const m = a?.m, fixed = Boolean(a?.answers.some((x) => x.vote)); // what the partners answered to stays as it was asked
    return (
      <SidePanel wide title={m ? tx('Edit the question') : tx('Ask the partners for a decision')} sub={m?.number ?? tx('It is settled when every partner has said yes')} close={m ? url({ id: m.id }) : url({})}>
        <form action={saveMatter} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="v" value={sp.v ?? ''} />
          {m ? <input type="hidden" name="id" value={m.id} /> : <Field label={tx('Venture')} required wide><select name="venture_id" required defaultValue={sp.v ?? only(live)} className="input"><option value="">—</option>{live.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>}
          {m && fixed && <><p className="text-[13px] sm:col-span-2">{tx('A partner has answered already: the question, its amount and its day stay as they were asked. The reason and the day it is needed can still be changed.')}</p><input type="hidden" name="title" value={m.title} /><input type="hidden" name="amount" value={amountInput(m.amount)} /><input type="hidden" name="asked_on" value={m.asked_on} /></>}
          {!fixed && <Field label={tx('What has to be decided?')} required wide><input name="title" required maxLength={200} defaultValue={m?.title} placeholder={tx('A second piling rig for the river piers')} className="input" /></Field>}
          <Field label={tx('Why, and what happens without it')} wide><textarea name="why" rows={3} maxLength={2000} defaultValue={m?.why ?? ''} className="input" /></Field>
          {!fixed && <Field label={tx('Amount')} hint={tx('in the currency of the account')}><input name="amount" inputMode="decimal" defaultValue={amountInput(m?.amount)} className="input tabular-nums" /></Field>}
          <Field label={tx('Needed by')} hint={tx('after this day the work waits for it')}><DateField name="needed_on" defaultValue={m?.needed_on ?? ''} /></Field>
          {!fixed && <Field label={tx('Asked on')}><DateField name="asked_on" defaultValue={m?.asked_on ?? today} /></Field>}
          <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
      </SidePanel>);
  }
  function Panel({ a, v }: { a: Asked; v: Venture }) {
    const m = a.m, here = url({ id: m.id }), isOpen = m.state === 'open', next = a.waits[0], quiet = a.quietIn !== null && a.quietIn < 0;
    const text = [tx('Decision {ref}: {title}', { ref: m.number, title: m.title }), m.why ?? '', m.amount !== null ? tx('Amount: {n}', { n: money(m.amount, v.currency) }) : '', m.needed_on ? tx('We need your answer by {d}.', { d: fmtDay(m.needed_on) }) : tx('Please answer in writing.'), a.quiet ? tx('By our agreement, no answer until {d} counts as a yes.', { d: fmtDay(a.quiet) }) : ''].filter(Boolean).join('\n');
    return (
      <SidePanel wide title={m.title} sub={`${m.number} · ${v.name}`} close={url({})} actions={<><Pill tone={MATTER_TONE[m.state]}>{MATTER_NAME[m.state]}</Pill>{can && isOpen && <Link href={url({ id: m.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}</>}>
        <div className="space-y-5">
          {isOpen && <p className={`text-[14px] ${a.late ? 'font-medium text-danger' : ''}`}>{nextOf(a)}</p>}
          {m.why && <p className="whitespace-pre-line text-[13px]">{m.why}</p>}
          <Props rows={[[tx('Amount'), m.amount !== null ? money(m.amount, v.currency) : false], [tx('Why every partner?'), needsAll(v, m.amount) ? tx('The agreement asks for everybody from {n}.', { n: money(v.both_over!, v.currency) }) : false], [tx('Asked on'), fmtDay(m.asked_on)], [tx('Needed by'), m.needed_on ? isOpen ? <Until key="n" on={m.needed_on} today={today} soon={7} /> : fmtDay(m.needed_on) : false], [tx('Silence counts as a yes after'), a.quiet ? fmtDay(a.quiet) : false], [tx('Settled on'), m.settled_on ? fmtDay(m.settled_on) : false], [tx('How it was settled'), m.result ?? false]]} />
          {isOpen && a.waits.length > 0 && <CopyText text={text} label={tx('Text for the partners')} className="btn-ghost" />}
          <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('Answers')}</p><ul className="divide-y divide-border/60">{a.answers.map((x) => (
            <li key={x.p.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2 text-[13px]"><span className="min-w-0"><span className="block font-medium">{x.p.name}</span>{x.vote && <span className="block text-[12px] text-muted">{[fmtDay(x.vote.on_day), x.vote.person, x.vote.note].filter(Boolean).join(' · ')}</span>}</span>
              <span className="flex items-center gap-2">{x.vote ? <Pill tone={x.vote.vote === 'yes' ? 'ok' : 'danger'}>{x.vote.vote === 'yes' ? (x.vote.silent ? tx('yes, by silence') : tx('yes')) : tx('no')}</Pill> : <Pill tone={isOpen ? 'gold' : 'muted'}>{isOpen ? tx('waits') : tx('no answer')}</Pill>}
                {can && isOpen && x.vote && <form action={answerMatter}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="partner_id" value={x.p.id} /><input type="hidden" name="clear" value="true" /><input type="hidden" name="back" value={here} /><button className="text-[12px] text-muted hover:text-ink">{tx('take back')}</button></form>}</span></li>))}</ul></div>
          {can && isOpen && next && <form action={answerMatter} data-reset className="grid grid-cols-1 items-start gap-3 rounded-xl border border-border p-4 sm:grid-cols-2"><p className="text-[13px] font-semibold sm:col-span-2">{tx('Enter an answer')}</p><input type="hidden" name="id" value={m.id} /><input type="hidden" name="back" value={here} />
            <Field label={tx('Partner')}><select name="partner_id" defaultValue={next.id} className="input">{a.waits.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field><Field label={tx('Day')}><DateField name="on" defaultValue={today} /></Field>
            <Field label={tx('Who answered')}><input name="person" maxLength={160} className="input" /></Field><Field label={tx('What was said')} hint={tx('needed for a no')}><input name="note" maxLength={1000} className="input" /></Field>
            <div className="flex flex-wrap gap-2 sm:col-span-2"><button name="vote" value="yes" className="btn-gold">{tx('The partner says yes')}</button><button name="vote" value="no" className="btn-ghost">{tx('The partner says no')}</button></div></form>}
          {can && isOpen && quiet && a.waits.length > 0 && <form action={silenceMatter} className="rounded-xl border border-border p-4"><input type="hidden" name="id" value={m.id} /><input type="hidden" name="back" value={here} /><p className="mb-2 text-[13px]">{tx('Nobody answered until {d}. By the agreement this is a yes.', { d: fmtDay(a.quiet) })}</p><ConfirmButton className="btn-ghost" title={tx('Enter the silence as a yes?')} message={tx('Every partner without an answer is entered with a yes on that day.')} confirmLabel={tx('Enter as a yes')}>{tx('Enter as a yes')}</ConfirmButton></form>}
          <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('Signed minutes and letters')}</p><Files supabase={supabase} type="jv_matter" id={m.id} back={here} can={can} /></div>
          {can && (isOpen ? <details className="rounded-xl border border-border p-4" open={a.no.length > 0}><summary className="cursor-pointer text-[13px] font-semibold">{tx('Settle it in another way')}</summary><p className="mt-2 text-[12px] text-muted">{v.split_rule ? tx('The agreement says: {t}', { t: v.split_rule }) : tx('The agreement does not say who decides when the partners disagree.')}</p>
            <form action={endMatter} className="mt-3 grid grid-cols-1 items-end gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={m.id} /><input type="hidden" name="back" value={here} /><Field label={tx('What came out of it?')} required><select name="state" required defaultValue="refused" className="input"><option value="refused">{tx('It is turned down')}</option><option value="agreed">{tx('It is agreed by the rule of the agreement')}</option><option value="dropped">{tx('The question is withdrawn')}</option></select></Field><Field label={tx('Day')}><DateField name="on" defaultValue={today} /></Field><Field label={tx('How was it settled?')} required wide><input name="result" required maxLength={1000} className="input" /></Field><button className="btn-ghost sm:col-span-2">{tx('Settle')}</button></form></details>
            : <form action={endMatter}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="state" value="open" /><input type="hidden" name="back" value={here} /><ConfirmButton className="btn-ghost" title={tx('Open this question again?')} message={tx('The answers stay as they are; one of them can be taken back.')} confirmLabel={tx('Open again')}>{tx('Open again')}</ConfirmButton></form>)}
          {can && isOpen && a.answers.every((x) => !x.vote) && <form action={dropMatter} className="border-t border-border pt-4"><input type="hidden" name="id" value={m.id} /><DeleteButton what={m.title} className="text-[13px] text-danger">{tx('Delete')}</DeleteButton></form>}
        </div>
      </SidePanel>);
  }
}
