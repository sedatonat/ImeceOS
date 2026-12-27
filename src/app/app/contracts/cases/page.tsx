import Link from 'next/link';
import { CalendarClock, Gavel, PiggyBank, Scale } from 'lucide-react';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import { Empty, Field, Pill, Props, SidePanel, Stat, StatGrid, StatusTabs, Timeline, MoreFields, Select, type Tone } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay, fmtNum, fmtMoney } from '@/lib/format';
import { CASE_KINDS, CASE_STATUS, CASE_STEPS } from '@/lib/claims';
import { leftOf, loadPeople, loadProjectNames } from '@/lib/claims-server';
import { fetchAll } from '@/lib/fetch-all';
import { numberInput } from '@/lib/number';
import { todayIst } from '@/lib/day';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx, L } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { addCaseStep, saveCase } from '../actions';
import { Left, PeopleSelect, ProjectSelect } from '../parts';

const RISK: Record<string, [string, Tone]> = L({ low: ['Low', 'ok'], medium: ['Medium', 'warn'], high: ['High', 'danger'] }) as any;
const DONE: Record<string, Tone> = { won: 'ok', settled: 'gold', lost: 'danger', closed: 'muted', open: 'gold' };

/** Disputes, lawsuits and enforcement files: next date, amount at stake, what has been set aside. Only people with the permission see this page. */
export default async function Cases(props: { searchParams: Promise<{ all?: string; tab?: string; id?: string; new?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), { data: org } = await supabase.rpc('current_org');
  const [{ data }, projects, people, { data: sees }, { data: can }, { data: steps }] = await Promise.all([
    fetchAll<any>(() => supabase.from('ct_cases').select('*')), loadProjectNames(supabase), loadPeople(supabase),
    supabase.rpc('has_perm', { p_org: org, p_key: 'contracts.cases.view' }), supabase.rpc('has_perm', { p_org: org, p_key: 'contracts.cases.manage' }),
    searchParams.id ? supabase.from('ct_case_steps').select('*').eq('case_id', searchParams.id).order('happened_on', { ascending: false }).limit(200) : Promise.resolve({ data: [] as any[] }),
  ]);
  const tab = searchParams.tab ?? 'open', qs = (o: Record<string, string | undefined>) => { const u = new URLSearchParams(); Object.entries({ tab: searchParams.tab, ...o }).forEach(([k, v]) => v && u.set(k, v)); return `/app/contracts/cases?${u}`; };
  const open = data.filter((c) => c.status === 'open'), rows = (tab === 'open' ? open : tab === 'done' ? data.filter((c) => c.status !== 'open') : data).sort((a, b) => (a.next_on ?? '9999').localeCompare(b.next_on ?? '9999') || b.opened_on.localeCompare(a.opened_on));
  const total = (list: any[], k: 'amount' | 'provision') => { const m = new Map<string, number>(); for (const c of list) if (Number(c[k])) m.set(c.currency, (m.get(c.currency) ?? 0) + Number(c[k])); return Array.from(m).sort((a, b) => b[1] - a[1]).map(([c, v]) => `${fmtNum(v, 0)} ${c}`); };
  const against = open.filter((c) => c.our_side === 'respondent'), ours = open.filter((c) => c.our_side === 'claimant'), next = open.filter((c) => c.next_on && c.next_on >= today).sort((a, b) => a.next_on.localeCompare(b.next_on)), none = open.filter((c) => !c.next_on || c.next_on < today);
  const sel = data.find((c) => c.id === searchParams.id), T = (l: string[]) => l[0] ?? '—';
  const Form = ({ c }: { c?: any }) => (
    <form action={saveCase} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{c && <input type="hidden" name="id" value={c.id} />}
      <Field label={tx('Kind')}><Select name="kind" defaultValue={c?.kind ?? 'lawsuit'} className="input">{Object.entries(CASE_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
      <Field label={tx('Our side')}><select name="our_side" defaultValue={c?.our_side ?? 'respondent'} className="input"><option value="respondent">{tx('Against us')}</option><option value="claimant">{tx('We started it')}</option></select></Field>
      <Field label={tx('Other party')} required><input name="other_party" required maxLength={200} defaultValue={c?.other_party ?? ''} className="input" /></Field>
      <Field label={tx('Project')}><ProjectSelect list={projects.list} value={c?.project_id} /></Field>
      <Field label={tx('What it is about')} required wide><textarea name="subject" required rows={2} maxLength={500} defaultValue={c?.subject ?? ''} className="input" /></Field>
      <Field label={tx('Opened on')}><DateField name="opened_on" defaultValue={c?.opened_on ?? today} /></Field>
      <Field label={tx('Amount at stake')}><input name="amount" inputMode="decimal" defaultValue={numberInput(c?.amount)} className="input" /></Field>
      <Field label={tx('Currency')}><Select name="currency" defaultValue={c?.currency ?? 'TRY'} className="input">{['TRY', 'USD', 'EUR', 'RUB', 'IQD'].map((x) => <option key={x}>{x}</option>)}</Select></Field>
      <Field label={tx('Risk of losing')}><Select name="risk" defaultValue={c?.risk ?? 'medium'} className="input">{Object.keys(RISK).map((k) => <option key={k} value={k}>{RISK[k][0]}</option>)}</Select></Field>
      <Field label={tx('Next date')}><DateField name="next_on" defaultValue={c?.next_on ?? ''} /></Field>
      <Field label={tx('What happens on that day')}><input name="next_what" maxLength={300} defaultValue={c?.next_what ?? ''} className="input" /></Field>
      <Field label={tx('Status')}><Select name="status" defaultValue={c?.status ?? 'open'} className="input">{Object.entries(CASE_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
      {c && <><Field label={tx('Ended on')} hint={tx('Needed when the status is not open')}><DateField name="closed_on" defaultValue={c.closed_on ?? ''} /></Field><Field label={tx('Result')}><input name="result" maxLength={1000} defaultValue={c.result ?? ''} className="input" /></Field></>}
      <MoreFields what={[tx('Court or board'), tx('File number'), tx('Lawyer'), tx('Set aside in the books'), tx('In charge')].join(', ')}>
        <Field label={tx('Court or board')}><input name="forum" maxLength={200} defaultValue={c?.forum ?? ''} className="input" /></Field>
        <Field label={tx('File number')}><input name="file_no" maxLength={80} defaultValue={c?.file_no ?? ''} className="input" /></Field>
        <Field label={tx('Lawyer')}><input name="lawyer" maxLength={160} defaultValue={c?.lawyer ?? ''} className="input" /></Field>
        <Field label={tx('Set aside in the books')}><input name="provision" inputMode="decimal" defaultValue={numberInput(c?.provision)} className="input" /></Field>
        <Field label={tx('In charge')}><PeopleSelect name="owner_id" list={people.list} value={c?.owner_id} /></Field>
      </MoreFields>
      <button className="btn-gold sm:col-span-2">{tx('Save')}</button>
    </form>);
  if (sees !== true) return <div><PageTitle title={tx('Disputes and lawsuits')} /><div className="p-4 sm:p-6"><div className="card"><Empty icon={Gavel} title={tx('This page is closed to you')} text={tx('Disputes are seen only by the people who follow them.')} action={<Link href="/app/why" className="btn-ghost">{tx('Why can’t I do this?')}</Link>} /></div></div></div>;
  return (
    <div>
      <PageTitle title={tx('Disputes and lawsuits')} sub={tx('Next date, amount at stake and what has been set aside')}>{can && <Link href={qs({ new: '1' })} scroll={false} className="btn-gold">{tx('Open a file')}</Link>}</PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Next date')} value={next[0] ? fmtDay(next[0].next_on) : '—'} tone={next[0] && leftOf(next[0].next_on, today)! <= 7 ? 'warn' : undefined} icon={CalendarClock} sub={next[0] ? `${next[0].other_party} · ${next[0].next_what ?? ''}` : tx('No date entered')} />
          <Stat label={tx('Against us')} value={T(total(against, 'amount'))} icon={Gavel} sub={tx('{n} open files', { n: against.length }) + (total(against, 'amount').length > 1 ? ` · ${total(against, 'amount').slice(1).join(' · ')}` : '')} />
          <Stat label={tx('We started it')} value={T(total(ours, 'amount'))} icon={Scale} sub={tx('{n} open files', { n: ours.length }) + (total(ours, 'amount').length > 1 ? ` · ${total(ours, 'amount').slice(1).join(' · ')}` : '')} />
          <Stat label={tx('Set aside in the books')} value={T(total(open, 'provision'))} icon={PiggyBank} tone={against.some((c) => c.risk === 'high' && !c.provision) ? 'warn' : undefined} sub={tx('{n} high risk files with nothing set aside', { n: against.filter((c) => c.risk === 'high' && !c.provision).length })} />
        </StatGrid>
        {!!none.length && <p className="rounded-xl border border-warn/50 bg-warn/10 px-4 py-2.5 text-[13px]">{tx('{n} open files have no coming date: {list}', { n: none.length, list: none.slice(0, 4).map((c) => c.number).join(', ') })}</p>}
        <StatusTabs cur={tab} href={(k) => qs({ tab: k })} tabs={[{ k: 'open', l: tx('Open'), n: open.length }, { k: 'done', l: tx('Ended'), n: data.length - open.length }, { k: 'all', l: tx('Everything'), n: data.length }]} />
        <div className="card overflow-x-auto"><table className="tbl min-w-full">
          <thead><tr><th>{tx('File')}</th><th>{tx('Next date')}</th><th className="num">{tx('Amount at stake')}</th><th>{tx('Risk of losing')}</th><th className="num">{tx('Set aside')}</th><th>{tx('Lawyer')}</th><th>{tx('Status')}</th></tr></thead>
          <tbody>{firstRows(rows, searchParams).map((c) => { const p = projects.of(c.project_id); return (
            <tr key={c.id}>
              <td className="min-w-[260px]"><Link href={qs({ id: c.id })} scroll={false} className="font-medium hover:text-gold">{c.other_party}</Link><span className="line-clamp-1 block text-[12px] text-muted">{c.subject}</span><span className="block text-[11px] text-muted">{[c.number, CASE_KINDS[c.kind], c.our_side === 'claimant' ? tx('We started it') : tx('Against us'), p?.job_no].filter(Boolean).join(' · ')}</span></td>
              <td className="min-w-[170px]">{c.status !== 'open' ? '—' : c.next_on ? <><Left days={leftOf(c.next_on, today)} /><span className="mt-0.5 block text-[11px] text-muted">{fmtDay(c.next_on)}{c.next_what ? ` · ${c.next_what}` : ''}</span></> : <span className="text-[13px] text-warn">{tx('No date entered')}</span>}</td>
              <td className="num whitespace-nowrap">{c.amount ? `${fmtNum(c.amount, 0)} ${c.currency}` : '—'}</td><td>{c.status === 'open' ? <Pill tone={RISK[c.risk][1]}>{RISK[c.risk][0]}</Pill> : '—'}</td>
              <td className={`num whitespace-nowrap ${c.status === 'open' && c.risk === 'high' && !c.provision ? 'text-danger' : ''}`}>{c.provision ? `${fmtNum(c.provision, 0)} ${c.currency}` : '—'}</td><td className="text-[13px]">{c.lawyer ?? '—'}</td><td><Pill tone={DONE[c.status]}>{CASE_STATUS[c.status]}</Pill></td>
            </tr>); })}</tbody>
        </table><MoreRows of={rows.length} />{!rows.length && <Empty title={tx('No files here')} />}</div>
      </div>
      {searchParams.new && can && <SidePanel wide title={tx('Open a file')} close={qs({ new: undefined })}><Form /></SidePanel>}
      {sel && (
        <SidePanel wide title={sel.other_party} sub={[sel.number, CASE_KINDS[sel.kind], sel.forum, sel.file_no].filter(Boolean).join(' · ')} close={qs({ id: undefined })} actions={<Pill tone={DONE[sel.status]}>{CASE_STATUS[sel.status]}</Pill>}>
          <div className="space-y-4">
            <p className="text-[14px]">{sel.subject}</p>
            {sel.status === 'open' && <section className="card ink p-4"><p className="text-[12px] text-muted">{tx('Next date')}</p><p className="mt-1 flex flex-wrap items-center gap-3 text-[18px] font-semibold">{sel.next_on ? fmtDay(sel.next_on) : tx('No date entered')}{sel.next_on && <Left days={leftOf(sel.next_on, today)} />}</p>{sel.next_what && <p className="mt-1 text-[13px] text-muted">{sel.next_what}</p>}</section>}
            <Props rows={[[tx('Our side'), sel.our_side === 'claimant' ? tx('We started it') : tx('Against us')], [tx('Amount at stake'), sel.amount ? `${fmtMoney(sel.amount)} ${sel.currency}` : '—'], [tx('Set aside in the books'), sel.provision ? `${fmtMoney(sel.provision)} ${sel.currency}` : '—'], [tx('Lawyer'), sel.lawyer], [tx('Opened on'), fmtDay(sel.opened_on)], [tx('Project'), projects.of(sel.project_id)?.name], [tx('Result'), sel.result]]} />
            <div className="card p-4"><p className="mb-3 text-[13px] font-semibold">{tx('Course of the file')}</p>
              <Timeline items={(steps ?? []).map((s: any) => ({ when: fmtDay(s.happened_on), who: people.name(s.created_by), text: <><b>{CASE_STEPS[s.kind]}</b> · {s.body}</>, tone: s.kind === 'decision' ? 'gold' : s.kind === 'hearing' ? 'info' : 'muted' }))} empty={tx('Nothing written yet.')} />
              {can && sel.status === 'open' && <form action={addCaseStep} className="mt-4 grid gap-2 border-t border-border pt-3 sm:grid-cols-[140px_150px_1fr]"><input type="hidden" name="id" value={sel.id} /><select name="kind" defaultValue="hearing" aria-label={tx('Kind')} className="input">{Object.entries(CASE_STEPS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><DateField name="happened_on" required defaultValue={today} /><input name="body" required className="input" placeholder={tx('What happened')} /><span className="self-center text-[12px] text-muted">{tx('Next date')}</span><DateField name="next_on" /><span className="flex gap-2"><input name="next_what" className="input" placeholder={tx('What happens on that day')} /><button className="btn-gold">{tx('Add')}</button></span></form>}</div>
            <div className="card p-4"><p className="mb-2 text-[13px] font-semibold">{tx('Files')}</p><Files supabase={supabase} type="ct_case" id={sel.id} back="/app/contracts/cases" can={!!can} /></div>
            {can && <details className="card p-4"><summary className="cursor-pointer text-[13px] font-semibold">{tx('Change the record')}</summary><div className="mt-3"><Form c={sel} /></div></details>}
          </div>
        </SidePanel>)}
    </div>
  );
}
