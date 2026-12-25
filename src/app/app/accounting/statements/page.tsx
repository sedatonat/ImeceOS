import Link from 'next/link';
import { ArrowDownToLine, BookOpen, CalendarClock, Scale } from 'lucide-react';
import CodePicker from '@/components/CodePicker';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, FilterChips, Pill, Section, SidePanel, Stat, StatGrid, StatusTabs, type Tone } from '@/components/ui';
import { SOURCE } from '@/lib/accounting';
import { dayDiff } from '@/lib/claims';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { fmtDateTimeS, fmtDay, fmtMoney } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { guess, ruleFor, type Guess, type OpenEntry } from '@/lib/statement-match';
import { loadBankAccounts, loadBookLines, loadLeft, loadOpenInvoices, loadRules, unexplained, type LeftLine } from '@/lib/statement-server';
import { L, tx } from '@/lib/tx';
import { money, sums } from '../../financing/parts';
import { AccNav, NoAccess } from '../nav';
import { addRule, bookKnown, bookLine, dropRule, linkLine, loadFile, noteLine, receiveLine, tryAgain, undoFile, unlinkLine } from './actions';

type SP = { a?: string; tab?: string; id?: string; new?: string };
const HOW = L({ auto: 'found by itself', hand: 'matched by hand', booked: 'booked from the bank' }) as Record<string, string>;
const SIDE = L({ in: 'money in', out: 'money out' }) as Record<string, string>;
const Sum = ({ v, cur, big }: { v: number; cur: string; big?: boolean }) => <span className={`whitespace-nowrap tabular-nums ${v < 0 ? '' : 'text-ok'} ${big ? 'text-[17px] font-semibold' : ''}`}>{v > 0 ? '+' : ''}{fmtMoney(v)} {cur}</span>;

/** The bank's own list against our books: only what one side has and the other has not is shown. */
export default async function Statements({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive(), rights = await loadRights(supabase, 'acc');
  if (!rights.has('acc.books.view')) return <div><PageHead title={tx('Bank statement')} /><NoAccess /></div>;
  const today = todayIst(), can = rights.has('acc.statements.change'), post = can && rights.has('acc.journal.post'), take = can && rights.has('acc.receipt.post'), accounts = await loadBankAccounts(supabase), used = accounts.filter((a) => a.to_on), pick = accounts.find((a) => a.id === sp.a);
  const [left, entries, invoices, rules] = await Promise.all([loadLeft(supabase, accounts), loadBookLines(supabase, used), loadOpenInvoices(supabase), loadRules(supabase)]);
  const tab = ['bank', 'books', 'done', 'files', 'rules'].includes(sp.tab ?? '') ? sp.tab! : left.length || !entries.length ? 'bank' : 'books', mine = <T extends { account: string }>(l: T[]) => l.filter((x) => !pick || x.account === pick.id), nameOf = (id: string) => accounts.find((a) => a.id === id)?.name ?? '';
  const to = (q: Partial<SP>) => { const p = new URLSearchParams(Object.entries({ a: sp.a, tab: sp.tab, ...q }).filter(([, v]) => v) as [string, string][]); return `/app/accounting/statements${p.size ? `?${p}` : ''}`; };
  const world = { entries, invoices, rules }, known = left.filter((l) => ruleFor(l, rules)), sel = left.find((l) => l.id === sp.id), late = used.map((a) => dayDiff(a.to_on!, today)).sort((a, b) => b - a)[0], loose = used.map((a) => ({ a, v: unexplained(a) })).filter((x) => Math.abs(x.v) > 0.005);
  const openIn = mine(left), openBooks = mine(entries), stale = left.filter((l) => dayDiff(l.on_day, today) > 7).length;
  return (
    <div>
      <PageHead title={tx('Does the bank agree with our books?')} kicker={tx('Accounting · bank statement')} sub={tx('Load the file of the bank. Lines that fit an entry disappear by themselves; what remains is missing on one of the two sides.')} />
      <AccNav at="/app/accounting/statements" />
      <div className="space-y-4 p-4 sm:p-6">
        {!accounts.length ? <div className="card"><Empty title={tx('No bank account yet')} text={tx('A statement belongs to a bank account.')} action={<Link href="/app/accounting/bank" className="btn-gold">{tx('Bank and cash')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('At the bank, not in our books')} value={left.length} tone={stale ? 'danger' : left.length ? 'warn' : 'ok'} icon={ArrowDownToLine} href={to({ a: '', tab: 'bank' })} sub={left.length ? sums(left.map((l) => [l.currency, Math.abs(l.amount)])) : tx('nothing is missing')} />
            <Stat label={tx('In our books, not at the bank')} value={entries.length} tone={entries.some((e) => dayDiff(e.on_day, today) > 7) ? 'danger' : entries.length ? 'warn' : 'ok'} icon={BookOpen} href={to({ a: '', tab: 'books' })} sub={entries.length ? sums(entries.map((e) => [accounts.find((a) => a.id === e.account)!.currency, Math.abs(e.amount)])) : tx('nothing is missing')} />
            <Stat label={tx('Difference nobody explains')} value={loose.length ? sums(loose.map((x) => [x.a.currency, Math.abs(x.v)])) : 0} tone={loose.length ? 'danger' : 'ok'} icon={Scale} sub={loose.length ? tx('It is older than the first statement') : used.length ? tx('every difference has its line') : tx('no statement loaded yet')} />
            <Stat label={tx('Last statement')} value={late === undefined ? '—' : late <= 1 ? tx('up to yesterday') : tx('{n} days ago', { n: late })} tone={late === undefined || late > 7 ? 'danger' : late > 3 ? 'warn' : 'ok'} icon={CalendarClock} sub={late === undefined ? tx('no statement loaded yet') : tx('the account that waits longest')} />
          </StatGrid>
          <Section title={tx('Bank accounts')} pad={false} action={can && <Link href={to({ new: '1' })} scroll={false} className="btn-gold">{tx('Load a statement')}</Link>}>
            <div className="overflow-x-auto"><table className="tbl w-full">
              <thead><tr><th>{tx('Bank account')}</th><th className="text-end">{tx('The bank says')}</th><th className="hidden text-end md:table-cell">{tx('Our books say')}</th><th className="text-end">{tx('Difference')}</th><th className="hidden lg:table-cell">{tx('What explains it')}</th><th className="hidden sm:table-cell">{tx('Loaded until')}</th></tr></thead>
              <tbody>{accounts.map((a) => { const d = a.to_on ? Math.round((a.closing! - a.books!) * 100) / 100 : null, x = unexplained(a), age = a.to_on ? dayDiff(a.to_on, today) : null; return (
                <tr key={a.id} className={pick?.id === a.id ? 'bg-gold/5' : ''}>
                  <td><Link href={to({ a: pick?.id === a.id ? '' : a.id })} scroll={false} className="font-medium hover:underline">{a.name}</Link><div className="text-[12px] text-muted sm:hidden">{a.to_on ? tx('up to {d}', { d: fmtDay(a.to_on) }) : tx('no statement loaded yet')}</div>{a.breaks > 0 && <div className="text-[12px] text-danger">{tx('{n} statements do not start where the one before ended', { n: a.breaks })}</div>}</td>
                  <td className="whitespace-nowrap text-end tabular-nums">{a.closing === null ? '—' : money(a.closing, a.currency)}</td><td className="hidden whitespace-nowrap text-end tabular-nums md:table-cell">{a.books === null ? '—' : money(a.books, a.currency)}</td>
                  <td className={`whitespace-nowrap text-end tabular-nums ${d ? 'font-semibold' : 'text-ok'}`}>{d === null ? '—' : d === 0 ? tx('none') : fmtMoney(d)}</td>
                  <td className="hidden text-[12px] text-muted lg:table-cell">{d === null ? '' : [a.bank_n && tx('{n} lines only the bank has', { n: a.bank_n }), a.book_n && tx('{n} entries only we have', { n: a.book_n }), Math.abs(x) > 0.005 && tx('{v} from before {d}', { v: fmtMoney(x), d: fmtDay(a.first_on) })].filter(Boolean).join(' · ') || tx('everything fits')}</td>
                  <td className="hidden sm:table-cell">{a.to_on ? <span className="inline-flex flex-wrap items-center gap-2"><span className="tabular-nums">{fmtDay(a.to_on)}</span>{age! > 3 && <Pill tone={age! > 7 ? 'danger' : 'warn'}>{tx('{n} days ago', { n: age })}</Pill>}</span> : <span className="text-muted">{tx('never')}</span>}</td>
                </tr>); })}</tbody>
            </table></div>
          </Section>
          <StatusTabs cur={tab} href={(k) => to({ tab: k })} tabs={[{ k: 'bank', l: tx('Not in our books'), n: openIn.length, tone: openIn.length ? 'warn' : 'muted' }, { k: 'books', l: tx('Not at the bank'), n: openBooks.length, tone: openBooks.length ? 'warn' : 'muted' }, { k: 'done', l: tx('Matched') }, { k: 'files', l: tx('Statements') }, { k: 'rules', l: tx('Rules'), n: rules.length }]} />
          {pick && <FilterChips chips={[{ label: pick.name, href: to({ a: '' }) }]} />}
          {tab === 'bank' && <Section pad={false} title={tx('The bank has these, our books do not')} action={<span className="flex flex-wrap gap-2">{can && used.length > 0 && left.length > 0 && <form action={tryAgain}><button className="btn-ghost" title={tx('Looks once more for entries written in the meantime')}>{tx('Look again')}</button></form>}{post && known.length > 0 && <form action={bookKnown}><button className="btn-ghost">{tx('Book the {n} lines our rules know', { n: known.length })}</button></form>}</span>}>
            {!openIn.length ? <Empty compact title={used.length ? tx('Every line of the bank is in our books') : tx('No statement loaded yet')} text={used.length ? undefined : tx('Download the statement from the website of the bank and load it here.')} action={!used.length && can && <Link href={to({ new: '1' })} scroll={false} className="btn-gold">{tx('Load a statement')}</Link>} /> :
              <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th className="hidden sm:table-cell">{tx('Day')}</th><th>{tx('What the bank wrote')}</th><th className="text-end">{tx('Amount')}</th><th className="hidden md:table-cell">{tx('What it may be')}</th><th /></tr></thead>
                <tbody>{openIn.slice(0, 200).map((l) => { const g = guess(l, world), old = dayDiff(l.on_day, today) > 7; return (
                  <tr key={l.id}>
                    <td className="hidden whitespace-nowrap tabular-nums sm:table-cell">{fmtDay(l.on_day)}{old && <div className="text-[12px] text-danger">{tx('{n} days open', { n: dayDiff(l.on_day, today) })}</div>}</td>
                    <td><Link href={to({ id: l.id })} scroll={false} className="font-medium hover:underline">{l.text}</Link><div className="text-[12px] text-muted"><span className="sm:hidden">{fmtDay(l.on_day)} · </span>{nameOf(l.account)}{l.note && <> · <i>{l.note}</i></>}</div><div className="mt-1 text-[12px] md:hidden"><Says g={g} cur={l.currency} /></div></td>
                    <td className="text-end"><Sum v={l.amount} cur={l.currency} /></td>
                    <td className="hidden text-[13px] md:table-cell"><Says g={g} cur={l.currency} /></td>
                    <td className="whitespace-nowrap text-end"><Quick l={l} g={g} post={post} take={take} can={can} back={to({})} open={to({ id: l.id })} /></td>
                  </tr>); })}</tbody></table></div>}
            {openIn.length > 200 && <p className="border-t border-border px-4 py-2 text-[12px] text-muted">{tx('The newest 200 of {n} lines.', { n: openIn.length })}</p>}
          </Section>}
          {tab === 'books' && <Section pad={false} title={tx('Our books have these, the bank does not')} sub={tx('A payment order that never left, a cheque nobody cashed, or an entry with a wrong amount or a wrong bank.')}>
            {!openBooks.length ? <Empty compact title={tx('Every entry stands at the bank')} /> :
              <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Day')}</th><th>{tx('Entry')}</th><th className="hidden md:table-cell">{tx('Party')}</th><th className="text-end">{tx('Amount')}</th><th className="hidden sm:table-cell">{tx('Written from')}</th></tr></thead>
                <tbody>{openBooks.map((e) => { const age = dayDiff(e.on_day, today), src = e.source_table ? SOURCE[e.source_table] : null, cur = accounts.find((a) => a.id === e.account)!.currency; return (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap tabular-nums">{fmtDay(e.on_day)}{age > 3 && <div className={`text-[12px] ${age > 7 ? 'text-danger' : 'text-muted'}`}>{tx('{n} days open', { n: age })}</div>}</td>
                    <td><Link href={`/app/accounting/entries/${e.journal_id}`} className="code text-gold hover:underline">{e.number}</Link><div className="text-[13px]">{e.text}</div><div className="text-[12px] text-muted">{nameOf(e.account)}</div></td>
                    <td className="hidden md:table-cell">{e.party ?? '—'}</td><td className="text-end"><Sum v={e.amount} cur={cur} /></td>
                    <td className="hidden sm:table-cell">{src ? <Link href={src[1](e.source_id ?? '')} className="text-gold hover:underline">{src[0]}</Link> : <span className="text-muted">{tx('by hand')}</span>}</td>
                  </tr>); })}</tbody></table></div>}
          </Section>}
          {tab === 'done' && <Done supabase={supabase} account={pick?.id} accounts={accounts} can={can} />}
          {tab === 'files' && <Files supabase={supabase} account={pick?.id} accounts={accounts} can={can} />}
          {tab === 'rules' && <Rules supabase={supabase} rules={rules} can={can} />}
        </>}
      </div>
      {sp.new && can && <SidePanel title={tx('Load a statement')} sub={tx('The file as the bank gives it: Excel, CSV, MT940 or CAMT.053')} close={to({ new: '' })}>
        <form action={loadFile} className="grid gap-4 sm:grid-cols-2">
          <Field label={tx('Bank account')} required wide hint={tx('Found by itself when the file holds the IBAN')}><select name="account" className="input" defaultValue={pick?.id ?? ''}><option value="">{tx('Choose')}</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.to_on ? ` · ${tx('up to {d}', { d: fmtDay(a.to_on) })}` : ''}</option>)}</select></Field>
          <Field label={tx('File')} required wide><input type="file" name="file" required className="input" accept=".xlsx,.csv,.txt,.sta,.940,.mt940,.xml" /></Field>
          <details className="sm:col-span-2"><summary className="cursor-pointer text-[13px] text-gold">{tx('The file holds no balance')}</summary><div className="mt-3 grid gap-4 sm:grid-cols-2"><Field label={tx('Balance at the start')} hint={tx('Only for the first statement of an account')}><input name="opening" inputMode="decimal" className="input text-end" /></Field><Field label={tx('Balance at the end')}><input name="closing" inputMode="decimal" className="input text-end" /></Field></div></details>
          <p className="text-[12px] text-muted sm:col-span-2">{tx('The first balance and all lines together have to make the last balance; otherwise nothing is loaded. The same file or the same days cannot be loaded twice.')}</p>
          <div className="sm:col-span-2"><button className="btn-gold">{tx('Load it')}</button></div>
        </form>
      </SidePanel>}
      {sel && <LinePanel supabase={supabase} l={sel} g={guess(sel, world)} entries={entries.filter((e) => e.account === sel.account)} account={nameOf(sel.account)} close={to({ id: '' })} rights={{ can, post, take }} invoices={invoices} />}
    </div>
  );
}

/** What the page thinks this line is, in one sentence. */
function Says({ g, cur }: { g: Guess; cur: string }) {
  if (g.k === 'rule') return <span>{g.rule.says || g.rule.words}</span>;
  if (g.k === 'invoice') return <span>{tx('Invoice {n} of {p}', { n: g.invoice.number, p: g.invoice.party })}{g.more > 0 && <span className="text-muted"> · {tx('{n} more with the same amount', { n: g.more })}</span>}</span>;
  if (g.k === 'entry') return <span>{tx('Entry {n} of {d}', { n: g.entry.number, d: fmtDay(g.entry.on_day) })}</span>;
  if (g.k === 'group') return <span>{tx('{n} entries together: {l}', { n: g.entries.length, l: g.entries.map((e) => e.number).join(', ') })}</span>;
  if (g.k === 'near') return <span className="text-warn">{g.swapped ? tx('Two digits changed places in {n}: {a} there', { n: g.entry.number, a: `${fmtMoney(g.entry.amount)} ${cur}` }) : tx('Close to {n}, {a} apart', { n: g.entry.number, a: `${fmtMoney(g.apart)} ${cur}` })}</span>;
  return <span className="text-muted">{tx('nothing in our books fits')}</span>;
}
/** The one press that settles the line when the page is sure; otherwise the way into it. */
function Quick({ l, g, post, take, can, back, open }: { l: LeftLine; g: Guess; post: boolean; take: boolean; can: boolean; back: string; open: string }) {
  const H = ({ x }: { x: Record<string, string | null> }) => <>{Object.entries({ id: l.id, back, ...x }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v ?? ''} />)}</>;
  if (g.k === 'rule' && post) return <form action={bookLine} className="inline"><H x={{ account: g.rule.account_id, party: g.rule.party_id, text: g.rule.says }} /><button className="btn-ghost !py-1">{tx('Book it')}</button></form>;
  if (g.k === 'invoice' && take && !g.more) return <form action={receiveLine} className="inline"><H x={{ invoice: g.invoice.id }} /><button className="btn-ghost !py-1">{tx('Enter the collection')}</button></form>;
  if ((g.k === 'entry' || g.k === 'group') && can) return <form action={linkLine} className="inline"><H x={{}} />{(g.k === 'entry' ? [g.entry] : g.entries).map((e) => <input key={e.id} type="hidden" name="entry" value={e.id} />)}<button className="btn-ghost !py-1">{tx('Match it')}</button></form>;
  return <Link href={open} scroll={false} className="btn-ghost !py-1">{tx('Open it')}</Link>;
}

async function LinePanel({ supabase, l, g, entries, account, close, rights, invoices }: { supabase: any; l: LeftLine; g: Guess; entries: OpenEntry[]; account: string; close: string; rights: { can: boolean; post: boolean; take: boolean }; invoices: Awaited<ReturnType<typeof loadOpenInvoices>> }) {
  const [{ data: gl }, { data: parties }, projects] = await Promise.all([
    supabase.from('acc_accounts').select('code, name').eq('is_postable', true).eq('is_active', true).order('code').limit(1000), supabase.from('acc_parties').select('id, name, kind').eq('is_active', true).order('name').order('id').limit(1000), loadProjects(supabase)]);
  const near = entries.filter((e) => Math.sign(e.amount) === Math.sign(l.amount)).sort((a, b) => Math.abs(a.amount - l.amount) - Math.abs(b.amount - l.amount) || a.id.localeCompare(b.id)).slice(0, 12), hit = new Set(g.k === 'entry' || g.k === 'near' ? [g.entry.id] : g.k === 'group' ? g.entries.map((e) => e.id) : []);
  const inv = l.amount > 0 ? invoices.filter((i) => i.currency === l.currency && i.open >= l.amount - 0.005).sort((a, b) => Math.abs(a.open - l.amount) - Math.abs(b.open - l.amount) || a.due.localeCompare(b.due) || a.id.localeCompare(b.id)).slice(0, 40) : [], first = g.k === 'rule' ? g.rule : null;
  const words = l.text.split(' ').filter((w) => !/\d/.test(w)).slice(0, 4).join(' ');
  return (
    <SidePanel wide title={l.text} sub={[account, fmtDay(l.on_day), l.ref].filter(Boolean).join(' · ')} close={close}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><Sum v={l.amount} cur={l.currency} big /><span className="text-[13px]"><Says g={g} cur={l.currency} /></span></div>
        {rights.can && near.length > 0 && <Section title={tx('It is already in our books')} sub={tx('Tick the entries that make this amount together.')}>
          <form action={linkLine} className="space-y-2"><input type="hidden" name="id" value={l.id} /><input type="hidden" name="back" value={close} />
            {near.map((e) => <label key={e.id} className="flex items-start gap-3 rounded-lg border border-border px-3 py-2 text-[13px]"><input type="checkbox" name="entry" value={e.id} defaultChecked={hit.has(e.id) && g.k !== 'near'} className="mt-0.5" /><span className="min-w-0 flex-1"><span className="code">{e.number}</span> · {fmtDay(e.on_day)}<span className="block text-muted">{[e.text, e.party].filter(Boolean).join(' · ')}</span></span><span className="text-end"><Sum v={e.amount} cur={l.currency} />{Math.abs(e.amount - l.amount) > 0.005 && <span className="block text-[12px] text-muted">{tx('{a} apart', { a: fmtMoney(Math.abs(e.amount - l.amount)) })}</span>}</span></label>)}
            <button className={g.k === 'entry' || g.k === 'group' ? 'btn-gold' : 'btn-ghost'}>{tx('Match the ticked ones')}</button>
          </form>
          {g.k === 'near' && <p className="mt-3 text-[12px] text-muted">{tx('The amount of our entry is wrong. Correct it at its source, then press “Look again”.')} <Link href={`/app/accounting/entries/${g.entry.journal_id}`} className="text-gold hover:underline">{g.entry.number}</Link></p>}
        </Section>}
        {rights.take && l.amount > 0 && <Section title={tx('It is money of a client')} sub={tx('The collection is entered from this line and closes the invoice.')}>
          <form action={receiveLine} className="grid items-start gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={l.id} /><input type="hidden" name="back" value={close} />
            <Field label={tx('Invoice')} wide><select name="invoice" className="input" defaultValue={g.k === 'invoice' ? g.invoice.id : ''}><option value="">{tx('no invoice, on account')}</option>{inv.map((i) => <option key={i.id} value={i.id}>{i.number} · {i.party} · {money(i.open, i.currency)} · {fmtDay(i.due)}</option>)}</select></Field>
            <Field label={tx('Client, when there is no invoice')}><select name="party" className="input" defaultValue=""><option value="">{tx('Choose')}</option>{(parties ?? []).filter((p: any) => p.kind === 'customer').map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label={tx('What it is')}><select name="kind" className="input"><option value="on_account">{tx('On account')}</option><option value="advance">{tx('Advance')}</option></select></Field>
            <div className="sm:col-span-2"><button className={g.k === 'invoice' ? 'btn-gold' : 'btn-ghost'}>{tx('Enter the collection')}</button></div>
          </form></Section>}
        {rights.post && <Section title={tx('Only the bank knows it')} sub={tx('Charges, interest, a refund: the voucher is written from this line.')}>
          <form action={bookLine} className="grid items-start gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={l.id} /><input type="hidden" name="back" value={close} />
            <Field label={tx('Account of the other side')} required><CodePicker name="account" codes={(gl ?? []) as { code: string; name: string }[]} defaultValue={first ? (first as any).account.split(' ')[0] : ''} /></Field>
            <Field label={tx('Party')} hint={tx('Needed for clients and suppliers')}><select name="party" className="input" defaultValue={first?.party_id ?? ''}><option value="">—</option>{(parties ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label={tx('Text in our books')}><input name="text" maxLength={160} defaultValue={first?.says ?? ''} placeholder={l.text} className="input" /></Field>
            <Field label={tx('Project')}><select name="project" className="input" defaultValue=""><option value="">—</option>{projects.live.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
            <Field label={tx('Day of the voucher')} hint={tx('Later than at the bank only when that month is closed')}><DateField name="on" defaultValue={l.on_day} required /></Field>
            {!first && <Field label={tx('Words of the bank')} hint={tx('The next line with these words is booked the same way with one press')}><input name="words" maxLength={80} defaultValue={words} className="input" /></Field>}
            {!first && <label className="flex items-center gap-2 text-[13px] sm:col-span-2"><input type="checkbox" name="keep" /> {tx('Remember it as a rule')}</label>}
            <div className="sm:col-span-2"><button className={g.k === 'rule' || g.k === 'none' ? 'btn-gold' : 'btn-ghost'}>{tx('Write the voucher')}</button></div>
          </form></Section>}
        {rights.can && <form action={noteLine} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"><input type="hidden" name="id" value={l.id} /><Field label={tx('Why is it still open?')}><input key={l.note ?? ''} name="note" maxLength={300} defaultValue={l.note ?? ''} placeholder={tx('e.g. asked the bank for the receipt')} className="input" /></Field><button className="btn-ghost">{tx('Keep the note')}</button></form>}
      </div>
    </SidePanel>
  );
}

async function Done({ supabase, account, accounts, can }: { supabase: any; account?: string; accounts: { id: string; name: string; currency: string }[]; can: boolean }) {
  let q = supabase.from('acc_statement_lines').select('id, cash_account_id, on_day, text, amount, acc_statement_links!inner(how, linked_at, acc_journal_lines(id, acc_journals(id, number, entry_date)))').order('on_day', { ascending: false }).order('id').limit(100);
  if (account) q = q.eq('cash_account_id', account);
  const { data } = await q, rows = (data ?? []) as any[];
  return (
    <Section pad={false} title={tx('The last {n} matched lines', { n: rows.length })}>
      {!rows.length ? <Empty compact title={tx('Nothing is matched yet')} /> : <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th className="hidden sm:table-cell">{tx('Day')}</th><th>{tx('What the bank wrote')}</th><th className="text-end">{tx('Amount')}</th><th>{tx('Our entries')}</th><th className="hidden md:table-cell">{tx('How')}</th><th /></tr></thead>
        <tbody>{rows.map((r) => { const a = accounts.find((x) => x.id === r.cash_account_id), k = r.acc_statement_links as any[]; return (
          <tr key={r.id}><td className="hidden whitespace-nowrap tabular-nums sm:table-cell">{fmtDay(r.on_day)}</td><td>{r.text}<div className="text-[12px] text-muted"><span className="sm:hidden">{fmtDay(r.on_day)} · </span>{a?.name}</div></td><td className="text-end"><Sum v={Number(r.amount)} cur={a?.currency ?? ''} /></td>
            <td className="text-[13px]">{k.map((x) => x.acc_journal_lines?.acc_journals).filter(Boolean).map((j: any) => <Link key={j.id} href={`/app/accounting/entries/${j.id}`} className="code block text-gold hover:underline" title={fmtDay(j.entry_date)}>{j.number}</Link>)}</td>
            <td className="hidden md:table-cell"><Pill tone={k[0]?.how === 'booked' ? 'info' : 'muted'}>{HOW[k[0]?.how] ?? ''}</Pill></td>
            <td className="text-end">{can && <form action={unlinkLine}><input type="hidden" name="id" value={r.id} />{k[0]?.how === 'booked' ? <ConfirmButton className="btn-ghost !py-1" title={tx('Take the match back?')} message={tx('The voucher or collection written from this line is reversed.')} confirmLabel={tx('Take it back')}>{tx('Take it back')}</ConfirmButton> : <button className="btn-ghost !py-1">{tx('Take it back')}</button>}</form>}</td></tr>); })}</tbody></table></div>}
    </Section>
  );
}

async function Files({ supabase, account, accounts, can }: { supabase: any; account?: string; accounts: { id: string; name: string; currency: string; to_on: string | null }[]; can: boolean }) {
  let q = supabase.from('acc_statements').select('id, cash_account_id, from_on, to_on, opening, closing, file_name, created_at, undone_on, undo_reason, acc_statement_lines(count), profiles:created_by(full_name)').order('to_on', { ascending: false }).order('id').limit(60);
  if (account) q = q.eq('cash_account_id', account);
  let { data, error } = await q;
  if (error) ({ data } = await supabase.from('acc_statements').select('id, cash_account_id, from_on, to_on, opening, closing, file_name, created_at, undone_on, undo_reason, acc_statement_lines(count)').order('to_on', { ascending: false }).order('id').limit(60));
  const rows = (data ?? []) as any[];
  return (
    <Section pad={false} title={tx('Loaded statements')}>
      {!rows.length ? <Empty compact title={tx('No statement loaded yet')} /> : <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Bank account')}</th><th>{tx('Days')}</th><th className="text-end">{tx('Lines')}</th><th className="hidden text-end md:table-cell">{tx('Balance at the end')}</th><th className="hidden lg:table-cell">{tx('File')}</th><th /></tr></thead>
        <tbody>{rows.map((r) => { const a = accounts.find((x) => x.id === r.cash_account_id); return (
          <tr key={r.id} className={r.undone_on ? 'text-muted' : ''}><td>{a?.name}</td><td className="whitespace-nowrap tabular-nums">{r.from_on === r.to_on ? fmtDay(r.to_on) : <>{fmtDay(r.from_on)} –<br className="sm:hidden" /> {fmtDay(r.to_on)}</>}</td><td className="text-end tabular-nums">{r.acc_statement_lines?.[0]?.count ?? 0}</td><td className="hidden whitespace-nowrap text-end tabular-nums md:table-cell">{money(Number(r.closing), a?.currency ?? '')}</td>
            <td className="hidden text-[12px] lg:table-cell">{r.file_name}<div className="text-muted">{fmtDateTimeS(r.created_at)}</div></td>
            <td className="text-end">{r.undone_on ? <span className="text-[12px]">{tx('taken back on {d}', { d: fmtDay(r.undone_on) })}: {r.undo_reason}</span> : can && <form action={undoFile}><input type="hidden" name="id" value={r.id} /><ConfirmButton className="btn-ghost !py-1" title={tx('Take this statement back?')} message={tx('Its lines and matches go; vouchers written from them are reversed. The file can be loaded again.')} confirmLabel={tx('Take it back')} reason={{ name: 'reason', label: tx('Why?'), required: true }}>{tx('Take it back')}</ConfirmButton></form>}</td></tr>); })}</tbody></table></div>}
    </Section>
  );
}

async function Rules({ supabase, rules, can }: { supabase: any; rules: Awaited<ReturnType<typeof loadRules>>; can: boolean }) {
  const [{ data: gl }, { data: recent }] = await Promise.all([supabase.from('acc_accounts').select('code, name').eq('is_postable', true).eq('is_active', true).order('code').limit(1000), supabase.from('acc_statement_lines').select('text, amount').order('on_day', { ascending: false }).order('id').limit(1000)]);
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Section pad={false} title={tx('What the bank writes, and where it belongs')} sub={tx('The charges and the interest come every month with the same words.')}>
        {!rules.length ? <Empty compact title={tx('No rule yet')} /> : <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Words of the bank')}</th><th className="hidden sm:table-cell">{tx('Direction')}</th><th>{tx('Account of the other side')}</th><th className="hidden md:table-cell">{tx('Text in our books')}</th><th className="text-end">{tx('Seen')}</th><th /></tr></thead>
          <tbody>{rules.map((r) => <tr key={r.id}><td className="font-medium">{r.words}</td><td className="hidden sm:table-cell">{r.side ? SIDE[r.side] : tx('both')}</td><td className="text-[13px]">{r.account}</td><td className="hidden text-[13px] md:table-cell">{r.says ?? '—'}</td><td className="text-end tabular-nums" title={tx('in the last {n} lines', { n: recent?.length ?? 0 })}>{(recent ?? []).filter((l: any) => ruleFor({ text: l.text, amount: Number(l.amount) }, rules)?.id === r.id).length}</td><td className="text-end">{can && <form action={dropRule}><input type="hidden" name="id" value={r.id} /><button className="btn-ghost !py-1">{tx('Remove')}</button></form>}</td></tr>)}</tbody></table></div>}
      </Section>
      {can && <Section title={tx('New rule')}><form action={addRule} data-reset className="grid gap-3">
        <Field label={tx('Words of the bank')} required hint={tx('Capital letters do not matter')}><input name="words" required minLength={3} maxLength={80} className="input" /></Field>
        <Field label={tx('Direction')}><select name="side" className="input"><option value="out">{SIDE.out}</option><option value="in">{SIDE.in}</option><option value="">{tx('both')}</option></select></Field>
        <Field label={tx('Account of the other side')} required><CodePicker name="account" codes={(gl ?? []) as { code: string; name: string }[]} /></Field>
        <Field label={tx('Text in our books')}><input name="says" maxLength={160} className="input" /></Field>
        <div><button className="btn-ghost">{tx('Add the rule')}</button></div>
      </form></Section>}
    </div>
  );
}
