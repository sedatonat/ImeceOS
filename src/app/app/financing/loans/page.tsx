import Link from 'next/link';
import { Banknote } from 'lucide-react';
import { Bar, Empty, Pill, Section, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { addDays } from '@/lib/claims';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { loanState, PER, whole, yearlyCost, type Loan } from '@/lib/financing';
import { loadBanks, loadDues, loadLoans } from '@/lib/financing-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import LoanForm from '../LoanForm';
import { NoSight, short, sums, Until } from '../parts';
import LoanPanel from './LoanPanel';

type SP = { id?: string; do?: string; s?: string; new?: string; due?: string };

/** What we owe the banks and leasing companies: what is left of each loan, the next payment, and what it really costs in a year. */
export default async function Loans(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), rights = await loadRights(supabase, 'financing');
  if (!rights.has('financing.records.view')) return <div><PageTitle title={tx('Loans and leasing')} /><div className="p-4 sm:p-6"><NoSight /></div></div>;
  const today = todayIst(), can = rights.has('financing.loans.change'), closed = sp.s === 'closed';
  const [banks, all, dues, projects] = await Promise.all([loadBanks(supabase), loadLoans(supabase), loadDues(supabase), loadProjects(supabase)]);
  const mine = all.filter((l) => l.status === 'active' || l.status === 'closed'), of = (l: Loan) => dues.get(l.id) ?? [], st = new Map(mine.map((l) => [l.id, loanState(of(l), today)]));
  const live = mine.filter((l) => l.status === 'active'), running = live.filter((l) => l.money_on), waiting = live.filter((l) => !l.money_on), done = mine.filter((l) => l.status === 'closed');
  const next = (l: Loan) => (l.money_on ? st.get(l.id)!.next?.due_on ?? '9999' : l.start_on), list = (closed ? done : live).sort((a, b) => closed ? (b.closed_on ?? '').localeCompare(a.closed_on ?? '') : next(a).localeCompare(next(b)));
  const late = running.flatMap((l) => st.get(l.id)!.late.map((d) => ({ l, d }))), month = running.flatMap((l) => of(l).filter((d) => !d.paid_on && !d.invoice_id && d.due_on <= addDays(today, 30)).map((d) => [l.currency, whole(d)] as [string, number]));
  const year = running.flatMap((l) => of(l).filter((d) => !d.paid_on && d.due_on <= addDays(today, 365)).map((d) => [l.currency, d.interest + d.tax + d.fee] as [string, number]));
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ s: closed ? 'closed' : undefined, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/financing/loans${x.size ? `?${x}` : ''}`; }, chosen = mine.find((l) => l.id === sp.id) ?? null;
  const rate = (l: Loan) => `${tx('{n}%', { n: fmtNum(l.rate, l.rate % 1 ? 2 : 0) })} ${PER[l.rate_per]}`;
  return (
    <div>
      <PageTitle title={tx('Loans and leasing')} sub={tx('What is left of each, the next payment, and what it costs in a year')}>{can && banks.live.length > 0 && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Enter a loan')}</Link>}</PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Still owed')} value={running.length ? sums(running.map((l) => [l.currency, st.get(l.id)!.left])) : 0} sub={tx('{n} loans and leases, principal only', { n: running.length })} />
          <Stat label={tx('Late')} value={late.length ? sums(late.map(({ l, d }) => [l.currency, whole(d)])) : 0} tone={late.length ? 'danger' : 'ok'} sub={late.length ? tx('{n} payments', { n: late.length }) : tx('every payment is entered')} />
          <Stat label={tx('Due in 30 days')} value={month.length ? sums(month) : 0} sub={tx('{n} payments', { n: month.length })} />
          <Stat label={tx('Interest and fees of the next year')} value={year.length ? sums(year) : 0} sub={tx('by the plans as they stand')} />
        </StatGrid>
        <StatusTabs cur={closed ? 'closed' : 'open'} href={(k) => (k === 'closed' ? '/app/financing/loans?s=closed' : '/app/financing/loans')} tabs={[{ k: 'open', l: tx('Open'), n: live.length, tone: 'ok' }, { k: 'closed', l: tx('Closed'), n: done.length }]} />
        <Section pad={false}>
          {list.length ? <div className="overflow-x-auto"><table className="tbl w-full sm:min-w-[980px]">
            <thead><tr><th>{tx('Loan')}</th><th className="hidden sm:table-cell">{tx('Bank')}</th><th className="!text-end hidden sm:table-cell">{tx('Amount')}</th><th className="w-[210px] hidden sm:table-cell">{tx('Still owed')}</th><th className="hidden sm:table-cell">{tx('Interest rate')}</th><th className="!text-end hidden sm:table-cell">{tx('Costs a year')}</th><th>{closed ? tx('Closed on') : tx('Next payment')}</th></tr></thead>
            <tbody>{list.map((l) => { const s = st.get(l.id)!, d = s.next, cost = yearlyCost(l.amount - l.fee, l.money_on ?? l.start_on, of(l)); return (
              <tr key={l.id} className={chosen?.id === l.id ? 'bg-gold/10' : ''}>
                <td><Link href={url({ id: l.id })} scroll={false} className="font-medium hover:text-gold">{l.title}</Link><span className="block text-[12px] text-muted">{[l.kind === 'lease' ? tx('Leasing') : tx('Bank loan'), l.number, projects.of(l.project_id)?.name].filter(Boolean).join(' · ')}</span><span className="block text-[12px] sm:hidden">{banks.of(l.bank_id)?.name} · {l.money_on ? tx('{a} of {b} is still owed', { a: short(s.left, l.currency), b: short(l.amount, l.currency) }) : short(l.amount, l.currency)}</span></td>
                <td className="hidden sm:table-cell">{banks.of(l.bank_id)?.name}</td>
                <td className="text-end tabular-nums hidden sm:table-cell">{short(l.amount, l.currency)}</td>
                <td className="hidden sm:table-cell">{l.money_on ? <><span className="mb-1 flex justify-between gap-2 text-[12px]"><span className="tabular-nums">{short(s.left, l.currency)}</span><span className="text-muted">{tx('{a} of {b} paid', { a: s.paid, b: s.n })}</span></span><Bar h={6} value={l.amount - s.left} max={l.amount} tone="ok" /></> : <Pill tone="info">{tx('the money is still to come')}</Pill>}</td>
                <td className="tabular-nums hidden sm:table-cell">{rate(l)}{l.floating && <span className="block text-[12px] text-muted">{tx('may change')}</span>}</td>
                <td className="text-end tabular-nums hidden sm:table-cell">{cost === null ? '—' : tx('{n}%', { n: fmtNum(cost, 1) })}</td>
                <td>{closed ? fmtDay(l.closed_on) : l.money_on ? d ? <><span className="block font-medium tabular-nums">{fmtNum(whole(d), 0)} {l.currency}</span><Until on={d.due_on} today={today} soon={7} /></> : <span className="text-muted">{tx('with the invoice')}</span> : <><span className="block text-[12px] text-muted">{tx('expected')}</span><Until on={l.start_on} today={today} soon={7} /></>}</td>
              </tr>); })}</tbody></table></div>
            : <Empty icon={Banknote} title={closed ? tx('No closed loan yet') : tx('No loan and no leasing')} text={closed ? undefined : banks.live.length ? tx('Enter a loan with its rate and its months; the payments stand in the weekly cash by themselves.') : tx('Enter the bank first.')} action={!closed && (can && banks.live.length ? <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Enter a loan')}</Link> : <Link href="/app/financing" className="btn-ghost">{tx('Bank limits')}</Link>)} />}
        </Section>
        {!closed && waiting.length > 0 && <p className="text-[12px] text-muted">{tx('Money that is still to come stands in the weekly cash on its expected day.')}</p>}
      </div>
      {sp.new && can && <SidePanel wide title={tx('Enter a loan')} sub={tx('To compare several banks first, use the page “Offers”')} close={url({})}><LoanForm banks={banks.live} projects={projects.live} today={today} /></SidePanel>}
      {chosen && !sp.new && <LoanPanel s={supabase} l={chosen} dues={of(chosen)} st={st.get(chosen.id)!} bank={banks.of(chosen.bank_id)?.name ?? ''} banks={banks.live} projects={projects} rights={rights} today={today} doing={sp.do} due={sp.due} close={url({})} at={(k, due) => url({ id: chosen.id, do: k, due })} />}
    </div>);
}
