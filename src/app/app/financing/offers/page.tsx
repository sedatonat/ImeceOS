import Link from 'next/link';
import { Scale } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import { Empty, Field, Pill, Section, Select, SidePanel } from '@/components/ui';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { loadPeople } from '@/lib/claims-server';
import { costOf, evenRise, PER, PLAN_NAME, whole, yearlyCost, type Loan, type Need } from '@/lib/financing';
import { loadBanks, loadDues, loadLoans, loadNeeds } from '@/lib/financing-server';
import { amountInput, fmtDay, fmtMoney, fmtNum } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { choose, dropLoan, dropNeed, saveNeed } from '../actions';
import LoanForm from '../LoanForm';
import { NoSight, short, Until } from '../parts';

type SP = { need?: string; new?: string; add?: string; edit?: string; offer?: string };
const CURRENCIES = ['TRY', 'EUR', 'USD', 'GBP'];

/** What money is needed for and what each bank asks for it, side by side and by the same measure: what it costs in a year with everything in it. */
export default async function Offers(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), rights = await loadRights(supabase, 'financing');
  if (!rights.has('financing.records.view')) return <div><PageTitle title={tx('Offers of the banks')} /><div className="p-4 sm:p-6"><NoSight /></div></div>;
  const today = todayIst(), can = rights.has('financing.loans.change'), decide = rights.has('financing.loans.decide');
  const [banks, needs, loans, dues, projects, people] = await Promise.all([loadBanks(supabase), loadNeeds(supabase), loadLoans(supabase), loadDues(supabase), loadProjects(supabase), loadPeople(supabase)]);
  const open = needs.filter((n) => !n.closed_on), closed = needs.filter((n) => n.closed_on), url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries(o).filter(([, v]) => v) as [string, string][]); return `/app/financing/offers${x.size ? `?${x}` : ''}`; };
  const read = (l: Loan) => { const d = dues.get(l.id) ?? [], t = d.map(whole); return { l, n: d.length, low: Math.min(...t), high: Math.max(...t), cost: costOf(d, l.fee), year: yearlyCost(l.amount - l.fee, l.start_on, d), end: d[d.length - 1]?.due_on ?? null }; };
  const adding = needs.find((n) => n.id === sp.add) ?? null, editing = needs.find((n) => n.id === sp.edit) ?? null, offer = loans.find((l) => l.id === sp.offer && l.status === 'offer') ?? null, offerNeed = offer && needs.find((n) => n.id === offer.need_id);
  const Table = ({ n }: { n: Need }) => {
    const rows = loans.filter((l) => l.need_id === n.id).map(read).sort((a, b) => (a.year ?? 1e9) - (b.year ?? 1e9)), own = rows.filter((r) => r.l.currency === n.currency), best = own[0], foreign = rows.filter((r) => r.l.currency !== n.currency && r.year !== null), perMonth = (l: Loan) => l.rate / (l.rate_per === 'year' ? 12 : 1);
    const lowest = own.length > 1 ? [...own].sort((a, b) => perMonth(a.l) - perMonth(b.l))[0] : null;
    if (!rows.length) return <p className="px-4 pb-4 text-[13px] text-muted">{tx('No offer yet. Ask at least three banks; the fee and the tax often weigh more than the rate.')}</p>;
    return <>
      <div className="overflow-x-auto"><table className="tbl w-full sm:min-w-[980px]">
        <thead><tr><th>{tx('Bank')}</th><th className="hidden sm:table-cell">{tx('What it says')}</th><th className="!text-end hidden sm:table-cell">{tx('Fee on the first day')}</th><th className="hidden sm:table-cell">{tx('How it is paid back')}</th><th className="!text-end hidden sm:table-cell">{tx('Each payment')}</th><th className="!text-end hidden sm:table-cell">{tx('Cost in total')}</th><th className="!text-end">{tx('Costs a year')}</th><th /></tr></thead>
        <tbody>{rows.map((r) => { const l = r.l, won = l.status === 'active' || l.status === 'closed', top = best && r.l.id === best.l.id && own.length > 1; return (
          <tr key={l.id} className={won ? 'bg-ok/10' : l.status === 'refused' ? 'text-muted' : ''}>
            <td><span className="font-medium">{banks.of(l.bank_id)?.name}</span>{won && <span className="ms-2"><Pill tone="ok">{tx('chosen')}</Pill></span>}<span className="block text-[12px] sm:hidden">{tx('{n}%', { n: fmtNum(l.rate, l.rate % 1 ? 2 : 0) })} {PER[l.rate_per]} · {PLAN_NAME[l.plan]}</span>{l.note && <span className="block max-w-[260px] text-[12px] text-muted">{l.note}</span>}</td>
            <td className="tabular-nums hidden sm:table-cell">{tx('{n}%', { n: fmtNum(l.rate, l.rate % 1 ? 2 : 0) })} {PER[l.rate_per]}{l.floating && <span className="block text-[12px] text-muted">{tx('may change')}</span>}</td>
            <td className="text-end tabular-nums hidden sm:table-cell">{l.fee ? short(l.fee, l.currency) : '—'}</td>
            <td className="hidden sm:table-cell">{PLAN_NAME[l.plan]}<span className="block text-[12px] text-muted">{[tx('{n} payments', { n: r.n }), r.end ? tx('until {d}', { d: fmtDay(r.end) }) : null].filter(Boolean).join(', ')}</span></td>
            <td className="text-end tabular-nums hidden sm:table-cell">{r.high - r.low < 1 ? short(r.high, l.currency) : `${short(r.low, '')} – ${short(r.high, l.currency)}`}</td>
            <td className="text-end tabular-nums hidden sm:table-cell">{short(r.cost, l.currency)}</td>
            <td className="text-end"><span className={`text-[15px] font-semibold tabular-nums ${top ? 'text-ok' : ''}`}>{r.year === null ? '—' : tx('{n}%', { n: fmtNum(r.year, 1) })}</span>{top && <span className="block text-[12px] text-ok">{tx('the cheapest')}</span>}</td>
            <td className="text-end">{l.status === 'offer' && <span className="inline-flex flex-wrap justify-end gap-2">{can && <Link href={url({ need: n.id, offer: l.id })} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}
              {decide && <form action={choose}><input type="hidden" name="id" value={l.id} /><ConfirmButton className="btn-ghost" title={tx('Take the offer of {b}?', { b: banks.of(l.bank_id)?.name ?? '' })} message={tx('The other offers are closed. The money and the payments stand in the weekly cash from now on.')} confirmLabel={tx('Take it')}>{tx('Take it')}</ConfirmButton></form>}</span>}
              {won && <Link href={`/app/financing/loans?id=${l.id}`} className="text-[12px] text-gold hover:underline">{tx('Open the loan')}</Link>}</td>
          </tr>); })}</tbody></table></div>
      {(lowest && best && lowest.l.id !== best.l.id || best && foreign.length > 0) && <div className="space-y-1 border-t border-border px-4 py-3 text-[13px]">
        {lowest && best && lowest.l.id !== best.l.id && <p>{tx('{a} names the lowest rate, but with its fee and its plan it costs {x}% a year; {b} costs {y}%.', { a: banks.of(lowest.l.bank_id)?.name ?? '', x: fmtNum(lowest.year ?? 0, 1), b: banks.of(best.l.bank_id)?.name ?? '', y: fmtNum(best.year ?? 0, 1) })}</p>}
        {best?.year != null && foreign.map((f) => <p key={f.l.id}>{f.year! < best.year! ? tx('The offer of {a} in {c} is cheaper as long as {c} rises by less than {p}% a year against {o}.', { a: banks.of(f.l.bank_id)?.name ?? '', c: f.l.currency, p: fmtNum(evenRise(best.year!, f.year!), 1), o: n.currency }) : tx('The offer of {a} in {c} is dearer even without a change of the exchange rate.', { a: banks.of(f.l.bank_id)?.name ?? '', c: f.l.currency })}</p>)}</div>}
    </>;
  };
  return (
    <div>
      <PageTitle title={tx('Offers of the banks')} sub={tx('What each bank asks, compared by what it really costs with tax and fees')}>{can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Money is needed')}</Link>}</PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {open.map((n) => <Section key={n.id} pad={false} title={n.title} n={loans.filter((l) => l.need_id === n.id).length} sub={<span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">{[`${fmtMoney(n.amount)} ${n.currency}`, projects.of(n.project_id)?.name].filter(Boolean).join(' · ')}{n.needed_on && <> · {tx('needed by')} <Until on={n.needed_on} today={today} /></>}{n.note && <span className="basis-full">{n.note}</span>}</span>}
          action={can && <span className="flex flex-wrap gap-2"><Link href={url({ need: n.id, edit: n.id })} scroll={false} className="btn-ghost max-sm:hidden">{tx('Edit')}</Link>{banks.live.length > 0 && <Link href={url({ need: n.id, add: n.id })} scroll={false} className="btn-ghost">{tx('Add an offer')}</Link>}</span>}><Table n={n} /></Section>)}
        {!open.length && <div className="card"><Empty icon={Scale} title={tx('No open question to the banks')} text={tx('Write down what the money is for, enter what each bank answers, and the page shows which offer costs least with everything in it.')} action={can && <Link href={url({ new: '1' })} scroll={false} className="btn-ghost">{tx('Money is needed')}</Link>} /></div>}
        {closed.length > 0 && <section className="space-y-3"><h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-muted">{tx('Decided')}</h2>
          {closed.map((n) => <details key={n.id} open={sp.need === n.id} className="card"><summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-3 px-4 py-3 text-[13px]"><span className="font-medium">{n.title}</span><span className="text-muted">{[`${short(n.amount, n.currency)}`, tx('decided on {d}', { d: fmtDay(n.closed_on) }), people.name(n.decided_by)].filter(Boolean).join(' · ')}</span></summary><Table n={n} /></details>)}</section>}
      </div>
      {(sp.new || editing) && can && <SidePanel title={editing ? editing.title : tx('Money is needed')} sub={tx('The offers of the banks are collected under it')} close={url({ need: sp.need })}>
        <form action={saveNeed} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{editing && <input type="hidden" name="id" value={editing.id} />}
          <Field label={tx('What for')} required wide><input name="title" required maxLength={160} defaultValue={editing?.title} className="input" /></Field>
          <Field label={tx('How much')} required><span className="flex gap-2"><input name="amount" required inputMode="decimal" defaultValue={editing ? amountInput(editing.amount) : ''} className="input min-w-0 flex-1 tabular-nums" /><Select name="currency" aria-label={tx('Currency')} defaultValue={editing?.currency ?? 'TRY'} className="input !w-24">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></span></Field>
          <Field label={tx('Needed by')}><DateField name="needed_on" defaultValue={editing?.needed_on ?? ''} /></Field>
          <Field label={tx('Project')} wide><Select name="project_id" defaultValue={editing?.project_id ?? ''} className="input"><option value="">{tx('Whole company')}</option>{projects.live.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
          <Field label={tx('Note')} wide><textarea name="note" rows={3} maxLength={1000} defaultValue={editing?.note ?? ''} className="input" /></Field><button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
        {editing && !loans.some((l) => l.need_id === editing.id) && <form action={dropNeed} className="mt-4"><input type="hidden" name="id" value={editing.id} /><DeleteButton what={editing.title} /></form>}
      </SidePanel>}
      {adding && can && <SidePanel wide title={tx('Add an offer')} sub={`${adding.title} · ${fmtMoney(adding.amount)} ${adding.currency}`} close={url({ need: adding.id })}><LoanForm need={adding} banks={banks.live} projects={projects.live} today={today} /></SidePanel>}
      {offer && offerNeed && can && <SidePanel wide title={banks.of(offer.bank_id)?.name ?? ''} sub={offerNeed.title} close={url({ need: offerNeed.id })}><LoanForm loan={offer} need={offerNeed} banks={banks.live} projects={projects.live} today={today} />
        <form action={dropLoan} className="mt-4"><input type="hidden" name="id" value={offer.id} /><input type="hidden" name="back" value={url({ need: offerNeed.id })} /><DeleteButton whole what={banks.of(offer.bank_id)?.name} /></form></SidePanel>}
    </div>);
}
