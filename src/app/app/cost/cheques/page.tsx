import Link from 'next/link';
import { AlertTriangle, CalendarClock, Landmark, Wallet } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, StatusTabs, Timeline, type Tone } from '@/components/ui';
import { money as amount } from '@/lib/accounting';
import { loadChequeMoves, loadCheques, loadOwed, loadTills, tillFor } from '@/lib/cash-desk-server';
import { ASK_AFTER, byUrgency, chequeState, CHEQUE_KIND, CHEQUE_STATUS, isOpen, NEXT, type Cheque, type ChequeState } from '@/lib/cheques';
import { loadPeople } from '@/lib/claims-server';
import { loadVendors } from '@/lib/completions-server';
import { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/supply-chain-server';
import { tx } from '@/lib/tx';
import { CostNav } from '../nav';
import { editCheque, moveCheque, undoCheque } from './actions';
import { ChequeForm, PassOn } from './ChequeForm';

type SP = { v?: string; id?: string; new?: string; edit?: string };
const TONE: Record<ChequeState, Tone> = { lost: 'danger', overdue: 'danger', show: 'warn', asked: 'info', pay: 'warn', week: 'gold', later: 'muted', passed_on: 'info', finished: 'muted' };
const sums = (list: Cheque[]) => { const by = new Map<string, number>(); for (const c of list) by.set(c.currency, (by.get(c.currency) ?? 0) + c.amount); return [...by].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${fmtNum(n, 0)} ${c}`).join(' + ') || '—'; };

/** Cheques and notes, both ways: where each one is, until when it can be shown, and which invoice it paid. */
export default async function Cheques({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive(), today = todayIst(), [rights, books] = await Promise.all([loadRights(supabase, 'maliyet'), loadRights(supabase, 'acc')]), can = rights.has('maliyet.cash.change');
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ v: sp.v, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/cost/cheques${q ? `?${q}` : ''}`; };
  const head = (more?: React.ReactNode) => <><PageHead title={tx('Cheques and notes')} kicker={tx('What customers gave us and what we gave to suppliers')} sub={tx('The invoice is closed the day the cheque changes hands; the bank account moves the day it is collected. If it comes back unpaid, the invoice is open again by itself.')}>{more}</PageHead><CostNav at="/app/cost/cheques" /></>;
  if (!rights.has('maliyet.cash.view')) return <div>{head()}<div className="p-4 sm:p-6"><div className="card"><Empty title={tx('Amounts are not shown to you')} text={tx('This page is for those with the right “Weekly cash, cheques and notes: see”.')} /></div></div></div>;
  const list = await loadCheques(supabase), sel = list.find((c) => c.id === sp.id) ?? null, form = can && !sel && (sp.new === 'in' || sp.new === 'out') ? sp.new : null;
  const [projects, tills, moves, people] = await Promise.all([loadProjects(supabase), loadTills(supabase), sel ? loadChequeMoves(supabase, sel.id) : [], sel ? loadPeople(supabase) : null]);
  const pass = can && sel?.status === 'portfolio', owed = form || pass ? await loadOwed(supabase) : null, vendors = form === 'out' || pass ? await loadVendors(supabase) : null;
  const customers = form === 'in' ? ((await supabase.from('acc_parties').select('id, name').eq('is_active', true).neq('kind', 'supplier').neq('kind', 'subcontractor').order('name').limit(1000)).data ?? []) as { id: string; name: string }[] : [];
  // Suppliers to whom something is owed; the full list of the company can hold thousands
  const firms = vendors && owed ? [...new Set(owed.bills.map((b) => b.who))].map((id) => ({ id, name: vendors.name(id) ?? '' })).filter((v) => v.name).sort((a, b) => a.name.localeCompare(b.name, 'tr')) : [];
  const view = sp.v === 'out' || sp.v === 'done' ? sp.v : 'in', st = (c: Cheque) => chequeState(c, today), open = { in: list.filter((c) => c.side === 'in' && st(c).state !== 'finished'), out: list.filter((c) => c.side === 'out' && isOpen(c)), done: list.filter((c) => st(c).state === 'finished') };
  const rows = [...open[view]].sort(view === 'done' ? (a, b) => b.due_on.localeCompare(a.due_on) : byUrgency(today)), show = open.in.filter((c) => ['show', 'lost'].includes(st(c).state)), pay = open.out.filter((c) => st(c).days <= 30), back = list.filter((c) => c.status === 'bounced'), first = show.sort((a, b) => a.show_by.localeCompare(b.show_by))[0];
  const says = (c: Cheque): string => { const { state, days } = st(c); return state === 'lost' ? tx('the time to show it has passed') : state === 'show' ? days === 0 ? tx('last day to show it is today') : c.kind === 'note' ? tx('ask for payment by {d}', { d: fmtDay(c.show_by) }) : tx('show it by {d}', { d: fmtDay(c.show_by) }) : state === 'overdue' ? tx('{n} days past its date', { n: -days }) : state === 'asked' ? days < -ASK_AFTER ? tx('no answer from the bank for {n} days', { n: -days }) : tx('At the bank, no answer yet')
    : state === 'pay' || state === 'week' ? days === 0 ? tx('due today') : days === 1 ? tx('due tomorrow') : tx('in {n} days', { n: days }) : state === 'passed_on' ? tx('with {f}', { f: c.endorsed_to ?? '—' }) : state === 'later' ? tx('in {n} days', { n: days }) : CHEQUE_STATUS[c.status]; };
  const money = (c: Cheque) => `${amount(c.amount)} ${c.currency}`, last = moves.filter((m) => !m.undone_at).at(-1), undo = !!last?.from_status && ['bank', 'collected', 'paid', 'endorsed'].includes(last.to_status), next = sel ? NEXT[sel.status] : [], accounts = sel ? tills.filter((t) => t.currency === sel.currency) : [];
  const Step = ({ to, label, main }: { to: string; label: string; main?: boolean }) => (
    <form action={moveCheque} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_150px_auto]"><input type="hidden" name="id" value={sel!.id} /><input type="hidden" name="to" value={to} />
      <Field label={tx('Bank account')}><select name="account" defaultValue={sel!.cash_account_id ?? tillFor(tills, sel!.currency)?.id} className="input">{accounts.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
      <Field label={tx('Date')}><DateField name="on" max={today} defaultValue={today} /></Field><button className={main ? 'btn-gold' : 'btn-ghost'}>{label}</button></form>);
  const Back = ({ to, title, message, label }: { to: string; title: string; message: string; label: string }) => (
    <form action={moveCheque} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_150px_auto]"><input type="hidden" name="id" value={sel!.id} /><input type="hidden" name="to" value={to} />
      <Field label={tx('Reason')} required><input name="note" required maxLength={500} className="input" /></Field><Field label={tx('Date')}><DateField name="on" max={today} defaultValue={today} /></Field><ConfirmButton className="btn-ghost text-danger" title={title} message={message} confirmLabel={label}>{label}</ConfirmButton></form>);
  return (
    <div>
      {head(can && <><Link href={url({ new: 'out' })} scroll={false} className="btn-ghost">{tx('Give a cheque')}</Link>{books.has('acc.receipt.post') && <Link href={url({ new: 'in' })} scroll={false} className="btn-gold">{tx('Take a cheque')}</Link>}</>)}
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('In our hands')} value={open.in.filter((c) => c.status !== 'endorsed').length} icon={Wallet} sub={sums(open.in.filter((c) => c.status !== 'endorsed'))} />
          <Stat label={tx('Can be collected now')} value={show.length} icon={CalendarClock} tone={first && st(first).days <= 2 ? 'danger' : show.length ? 'warn' : undefined} sub={first ? tx('the first one until {d}', { d: fmtDay(first.show_by) }) : tx('none has reached its date')} />
          <Stat label={tx('We pay within 30 days')} value={pay.length} icon={Landmark} tone={pay.some((c) => st(c).days < 0) ? 'danger' : undefined} sub={sums(pay)} />
          <Stat label={tx('Came back unpaid')} value={back.length} icon={AlertTriangle} tone={back.length ? 'danger' : 'ok'} sub={back.length ? sums(back) : tx('none so far')} />
        </StatGrid>
        <div className="card">
          <div className="px-2"><StatusTabs cur={view} href={(k) => url({ v: k === 'in' ? undefined : k })} tabs={[{ k: 'in', l: tx('Taken from customers'), n: open.in.length, tone: 'ok' }, { k: 'out', l: tx('Given to suppliers'), n: open.out.length, tone: 'gold' }, { k: 'done', l: tx('Finished'), n: open.done.length, tone: 'muted' }]} /></div>
          {rows.length ? <ul className="divide-y divide-border/60">{rows.slice(0, 200).map((c) => (
            <li key={c.id}><Link href={url({ id: c.id })} scroll={false} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[13px] hover:bg-surface-2/50 lg:grid-cols-[minmax(0,1fr)_minmax(0,220px)_110px_150px_210px] ${sel?.id === c.id ? 'bg-gold/10' : ''}`}>
              <span className="min-w-0"><b className="block truncate font-medium">{c.who}</b><span className="block truncate text-[12px] text-muted">{[CHEQUE_KIND[c.kind], c.number, c.bank].filter(Boolean).join(' · ')}</span></span>
              <span className="hidden min-w-0 truncate text-[12px] text-muted lg:block">{c.papers?.join(', ') ?? tx('on account')}</span>
              <span className="hidden tabular-nums lg:block">{fmtDay(c.due_on)}</span><span className="text-end font-medium tabular-nums">{money(c)}</span>
              <span className="max-lg:col-span-2 lg:text-end"><Pill tone={c.status === 'bounced' ? 'danger' : ['collected', 'paid'].includes(c.status) ? 'ok' : TONE[st(c).state]}>{c.status === 'bank' && st(c).days > 0 ? `${CHEQUE_STATUS.bank} · ${says(c)}` : says(c)}</Pill></span></Link></li>))}</ul>
            : <Empty title={view === 'in' ? tx('No cheque or note in hand') : view === 'out' ? tx('No cheque of ours is waiting') : tx('Nothing finished yet')} text={tx('A cheque entered here also appears in the weekly cash, on its own date.')} />}
          {rows.length > 200 && <p className="border-t border-border/60 px-4 py-2 text-[12px] text-muted">{tx('The first {n} of {total} are listed.', { n: 200, total: rows.length })}</p>}
        </div>
      </div>

      {form && <SidePanel wide title={form === 'in' ? tx('Take a cheque') : tx('Give a cheque')} close={url({})}>
        {form === 'out' && !firms.length ? <Empty compact title={tx('No supplier is waiting for a payment')} /> : <ChequeForm side={form} people={form === 'in' ? customers : firms} papers={(form === 'in' ? owed?.sales : owed?.bills) ?? []} tills={tills} projects={projects.live.map((p) => ({ id: p.id, name: p.name }))} currencies={[...new Set(['TRY', ...tills.map((t) => t.currency)])]} today={today} />}</SidePanel>}

      {sel && <SidePanel wide title={sel.who} sub={`${CHEQUE_KIND[sel.kind]} ${sel.number} · ${money(sel)}`} close={url({})} actions={can && isOpen(sel) && !sp.edit ? <Link href={url({ id: sel.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link> : undefined}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2"><Pill tone={sel.status === 'bounced' ? 'danger' : ['collected', 'paid'].includes(sel.status) ? 'ok' : 'gold'}>{CHEQUE_STATUS[sel.status]}</Pill>{isOpen(sel) && st(sel).state !== 'asked' && <Pill tone={TONE[st(sel).state]}>{says(sel)}</Pill>}</div>
          {st(sel).state === 'lost' && <p className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-[13px]">{tx('The last day to show it was {d}. The bank does not have to pay any more; talk to the legal department before you give it back.', { d: fmtDay(sel.show_by) })}</p>}
          {sp.edit && can && isOpen(sel) ? <form action={editCheque} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={sel.id} />
            <Field label={sel.kind === 'note' ? tx('Note no.') : tx('Cheque no.')} required><input name="number" required maxLength={60} defaultValue={sel.number} className="input" /></Field><Field label={tx('Bank on the paper')}><input name="bank" maxLength={120} defaultValue={sel.bank ?? ''} className="input" /></Field>
            <Field label={tx('Date on the paper')} required><DateField name="due" required defaultValue={sel.due_on} /></Field><Field label={tx('Note')}><input name="note" maxLength={500} defaultValue={sel.note ?? ''} className="input" /></Field>
            {sel.kind === 'cheque' && <label className="flex items-center gap-2 text-[13px] sm:col-span-2"><input type="checkbox" name="same_place" defaultChecked={sel.same_place} />{tx('Payable in the city where it was written: shown to the bank within 10 days, otherwise within a month')}</label>}
            <p className="text-[12px] text-muted sm:col-span-2">{tx('The amount and the owner cannot be changed, because they are in the books. Give the cheque back and enter it again.')}</p><button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
          : <Props rows={[[sel.side === 'in' ? tx('Taken on') : tx('Given on'), fmtDay(sel.entered_on)], [tx('Date on the paper'), fmtDay(sel.due_on)], ...(sel.side === 'in' ? [[sel.kind === 'note' ? tx('Protest by') : tx('Show it by'), fmtDay(sel.show_by)] as [string, string]] : []), ...(sel.bank ? [[tx('Bank'), sel.bank] as [string, string]] : []), ...(sel.drawer ? [[tx('Drawer'), sel.drawer] as [string, string]] : []), ...(sel.account ? [[tx('Our account'), sel.account] as [string, string]] : []),
              ...(sel.endorsed_to ? [[tx('Passed on to'), sel.endorsed_to] as [string, string]] : []), [tx('Paid with it'), sel.papers?.join(', ') ?? tx('on account')], ...(sel.project_id ? [[tx('Project'), projects.of(sel.project_id)?.name ?? '—'] as [string, string]] : []), ...(sel.note ? [[tx('Note'), sel.note] as [string, string]] : [])]} />}
          {can && !sp.edit && next.length > 0 && <Section title={tx('Next step')}><div className="space-y-4">
            {sel.status === 'portfolio' && <Step to="bank" label={tx('Handed to the bank')} main />}
            {next.includes('collected') && <Step to="collected" label={tx('Money arrived')} main={sel.status === 'bank'} />}
            {next.includes('paid') && <Step to="paid" label={tx('Paid by the bank')} main />}
            {pass && firms.length > 0 && <details><summary className="cursor-pointer select-none text-[13px] font-medium text-gold">{tx('Pass it on to a supplier')}</summary><div className="mt-3"><PassOn id={sel.id} amount={sel.amount} currency={sel.currency} people={firms} papers={owed?.bills ?? []} today={today} /></div></details>}
            {next.includes('bounced') && <details><summary className="cursor-pointer select-none text-[13px] text-danger">{tx('It came back unpaid')}</summary><div className="mt-3"><Back to="bounced" title={tx('Did it come back unpaid?')} message={tx('The invoices it had paid are open again.')} label={tx('Record it')} /></div></details>}
            {next.includes('returned') && <details><summary className="cursor-pointer select-none text-[13px] text-muted">{tx('Give it back to the customer')}</summary><div className="mt-3"><Back to="returned" title={tx('Give the cheque back?')} message={tx('The invoices it had paid are open again.')} label={tx('Give back')} /></div></details>}
            {next.includes('cancelled') && <details><summary className="cursor-pointer select-none text-[13px] text-danger">{tx('Take our cheque back')}</summary><div className="mt-3"><Back to="cancelled" title={tx('Cancel this cheque?')} message={tx('The invoices it had paid are open again.')} label={tx('Cancel the cheque')} /></div></details>}
          </div></Section>}
          <Section title={tx('What happened')} action={can && undo ? <form action={undoCheque}><input type="hidden" name="id" value={sel.id} /><button className="text-[12px] text-gold hover:underline">{tx('Undo the last step')}</button></form> : undefined}>
            <Timeline items={[...moves].reverse().map((m) => ({ when: fmtDay(m.on_date), who: m.created_by ? people?.name(m.created_by) ?? undefined : undefined, text: <span className={m.undone_at ? 'line-through opacity-60' : ''}>{CHEQUE_STATUS[m.to_status]}{m.note ? `: ${m.note}` : ''}</span>, tone: m.to_status === 'bounced' ? 'danger' : ['collected', 'paid'].includes(m.to_status) ? 'ok' : 'gold' }))} /></Section>
          <Section title={tx('Files')} sub={tx('A photo of both sides')}><Files supabase={supabase} type="fin_cheque" id={sel.id} back={url({ id: sel.id })} can={can} /></Section>
        </div></SidePanel>}
    </div>
  );
}
