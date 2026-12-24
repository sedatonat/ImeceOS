import Link from 'next/link';
import { CalendarClock, FilePlus2, FileX2, ReceiptText } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import CopyText from '@/components/CopyText';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, StatusTabs, type Tone } from '@/components/ui';
import { loadIncoming } from '@/lib/cash-desk-server';
import { loadVendors } from '@/lib/completions-server';
import { loadProjects } from '@/lib/design-server';
import { money as amount } from '@/lib/accounting';
import { fmtDay, fmtNum } from '@/lib/format';
import { finding, inState, objectionText, type Finding, type Incoming } from '@/lib/incoming';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/supply-chain-server';
import { tx } from '@/lib/tx';
import { fetchNow, loadFiles, objectInvoice } from './actions';
import TakeForm from './TakeForm';

type SP = { v?: string; id?: string; load?: string };
const TONE: Record<Finding['code'], Tone> = { twin: 'danger', unknown: 'warn', no_order: 'warn', over: 'danger', under: 'gold', match: 'ok' };
const sums = (list: Incoming[]) => { const by = new Map<string, number>(); for (const i of list) by.set(i.currency, (by.get(i.currency) ?? 0) + (i.payable ?? 0)); return [...by].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${fmtNum(n, 0)} ${c}`).join(' + ') || '—'; };

/** Every invoice that arrived, next to the order and to what came to site, while there are still days to object. */
export default async function IncomingDesk({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive(), today = todayIst(), [rights, cost] = await Promise.all([loadRights(supabase, 'edoc'), loadRights(supabase, 'maliyet')]), can = rights.has('edoc.inbox.answer');
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ v: sp.v, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/edoc/incoming${q ? `?${q}` : ''}`; };
  const head = (more?: React.ReactNode) => <PageHead title={tx('Incoming invoices')} kicker={tx('Compared with the order and with what came to site')} sub={tx('An invoice nobody objects to in time counts as accepted. Here the days are counted, the invoice is put next to the order and the goods, and with one button it becomes a record: nobody types it again.')}>{more}</PageHead>;
  if (!rights.has('edoc.documents.view')) return <div>{head()}<div className="p-4 sm:p-6"><div className="card"><Empty title={tx('You are not allowed to view e-documents')} text={tx('An organisation admin or finance approval profile is required.')} /></div></div></div>;
  const [all, projects, { data: set }, { data: notes }] = await Promise.all([loadIncoming(supabase), loadProjects(supabase), supabase.from('fin_company_settings').select('invoice_object_days, org_id').order('org_id', { nullsFirst: false }).limit(1).maybeSingle(),
    supabase.from('edoc_inbox').select('id, number, sender_name, sender_vkn, issue_date, order_ref').eq('kind', 'eirsaliye').order('issue_date', { ascending: false }).limit(200)]);
  const days = Number(set?.invoice_object_days ?? 8), st = (i: Incoming) => inState(i, today), of = { wait: all.filter((i) => ['waiting', 'late'].includes(st(i).state)), done: all.filter((i) => st(i).state === 'recorded'), objected: all.filter((i) => st(i).state === 'objected') };
  const view = sp.v === 'done' || sp.v === 'objected' || sp.v === 'notes' ? sp.v : 'wait', rows = view === 'notes' ? [] : [...of[view]].sort(view === 'wait' ? (a, b) => Number(st(a).state === 'late') - Number(st(b).state === 'late') || a.object_by.localeCompare(b.object_by) : (a, b) => (b.answered_on ?? b.received_on).localeCompare(a.answered_on ?? a.received_on));
  const run = of.wait.filter((i) => st(i).state === 'waiting'), late = of.wait.filter((i) => st(i).state === 'late'), first = [...run].sort((a, b) => a.object_by.localeCompare(b.object_by))[0], bad = of.wait.map((i) => ({ i, f: finding(i) })).filter((x) => ['over', 'twin'].includes(x.f.code)), sel = all.find((i) => i.id === sp.id) ?? null;
  const vendors = sel?.open && can ? (await loadVendors(supabase)).list : [];
  const left = (i: Incoming): { tone: Tone; text: string } => { const s = st(i); return s.state === 'recorded' ? { tone: 'ok', text: tx('recorded') } : s.state === 'objected' ? { tone: 'gold', text: i.by_letter ? tx('objected by letter') : tx('objected') } : s.state === 'late' ? { tone: 'muted', text: tx('counts as accepted') } : { tone: s.days <= 2 ? 'danger' : 'warn', text: s.days === 0 ? tx('last day to object is today') : tx('{n} days left to object', { n: s.days }) }; };
  const says = (i: Incoming): { tone: Tone; text: string } => { const f = finding(i), a = `${fmtNum(Math.abs(f.diff), 0)} ${i.currency}`; return { tone: TONE[f.code], text: f.code === 'twin' ? tx('Same number is already recorded') : f.code === 'unknown' ? tx('Sender is not among the suppliers') : f.code === 'no_order' ? tx('No goods wait for an invoice') : f.code === 'over' ? tx('{a} more than what came', { a }) : f.code === 'under' ? tx('{a} less than what came', { a }) : tx('As the goods that came') }; };
  const Reason = ({ i }: { i: Incoming }) => <form action={objectInvoice} className="space-y-3"><input type="hidden" name="id" value={i.id} /><Field label={tx('What is wrong with it?')} required><textarea name="note" required rows={3} maxLength={1000} defaultValue={finding(i).code === 'over' ? tx('The invoice is {a} above the goods delivered to our site and not invoiced before.', { a: `${fmtNum(finding(i).diff, 2)} ${i.currency}` }) : finding(i).code === 'twin' ? tx('The invoice with this number was already sent to us.') : ''} className="input" /></Field>
    <ConfirmButton className="btn-danger w-full" title={tx('Object to this invoice?')} message={i.scenario === 'TICARI' ? tx('The refusal goes to the sender through the e-invoice system.') : tx('A basic e-invoice cannot be refused in the system. The text of the letter is ready in the next step; send it the same day.')} confirmLabel={tx('Object')}>{tx('Object')}</ConfirmButton></form>;
  return (
    <div>
      {head(can && <><form action={fetchNow}><button className="btn-ghost">{tx('Ask the provider now')}</button></form><Link href={url({ load: '1' })} scroll={false} className="btn-ghost">{tx('Load e-invoice files')}</Link></>)}
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Days to object are running')} value={run.length} icon={CalendarClock} tone={first ? (st(first).days <= 2 ? 'danger' : 'warn') : 'ok'} sub={first ? tx('the first one until {d}', { d: fmtDay(first.object_by) }) : tx('no invoice is waiting')} />
          <Stat label={tx('Accepted, not recorded')} value={late.length} icon={FilePlus2} tone={late.length ? 'warn' : 'ok'} sub={late.length ? sums(late) : tx('every one is recorded')} />
          <Stat label={tx('Something is wrong')} value={bad.length} icon={FileX2} tone={bad.length ? 'danger' : 'ok'} sub={bad.length ? tx('more than what came, or sent twice') : tx('all fit the goods')} />
          <Stat label={tx('Recorded in 120 days')} value={of.done.length} icon={ReceiptText} sub={tx('from {n} suppliers', { n: new Set(of.done.map((i) => i.vendor_id ?? i.sender_name)).size })} />
        </StatGrid>
        <div className="card">
          <div className="px-2"><StatusTabs cur={view} href={(k) => url({ v: k === 'wait' ? undefined : k })} tabs={[{ k: 'wait', l: tx('To decide'), n: of.wait.length, tone: 'warn' }, { k: 'done', l: tx('Recorded'), n: of.done.length, tone: 'ok' }, { k: 'objected', l: tx('Objected to'), n: of.objected.length, tone: 'gold' }, ...((notes ?? []).length ? [{ k: 'notes', l: tx('Despatch notes'), n: (notes ?? []).length }] : [])]} /></div>
          {view === 'notes' ? <ul className="divide-y divide-border/60">{(notes ?? []).map((x: any) => <li key={x.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2.5 text-[13px]"><span className="min-w-0"><b className="block truncate font-medium">{x.sender_name}</b><span className="block truncate text-[12px] text-muted">{[x.number, x.order_ref].filter(Boolean).join(' · ')}</span></span><span className="flex items-center gap-3 tabular-nums">{fmtDay(x.issue_date)}<a href={`/app/edoc/xml/${x.id}?gelen=1`} className="text-gold hover:underline">XML</a></span></li>)}</ul>
            : rows.length ? <ul className="divide-y divide-border/60">{rows.slice(0, 200).map((i) => { const l = left(i), s = says(i); return (
              <li key={i.id}><Link href={url({ id: i.id })} scroll={false} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[13px] hover:bg-surface-2/50 lg:grid-cols-[minmax(0,1fr)_170px_230px_200px] ${sel?.id === i.id ? 'bg-gold/10' : ''}`}>
                <span className="min-w-0"><b className="block truncate font-medium">{i.vendor ?? i.sender_name}</b><span className="block truncate text-[12px] text-muted">{[i.number, i.order_ref, fmtDay(i.issue_date)].filter(Boolean).join(' · ')}</span></span>
                <span className="text-end font-medium tabular-nums">{amount(i.payable)} {i.currency}</span>
                <span className={`text-[12px] lg:text-end ${view === 'wait' ? s.tone === 'danger' ? 'font-medium text-danger' : s.tone === 'ok' ? 'text-ok' : 'text-muted' : 'text-muted'}`}>{view === 'wait' ? s.text : i.answer_note ?? (i.answered_on ? fmtDay(i.answered_on) : '')}</span>
                <span className="text-end"><Pill tone={l.tone}>{l.text}</Pill></span></Link></li>); })}</ul>
            : <Empty title={view === 'wait' ? tx('No invoice waits for a decision') : tx('Nothing here yet')} text={view === 'wait' ? tx('New ones come from the provider every 10 minutes. Without a provider, save the files from the portal of the tax office and load them here.') : undefined} />}
          {rows.length > 200 && <p className="border-t border-border/60 px-4 py-2 text-[12px] text-muted">{tx('The first {n} of {total} are listed.', { n: 200, total: rows.length })}</p>}
        </div>
      </div>

      {sp.load && can && !sel && <SidePanel title={tx('Load e-invoice files')} sub={tx('XML files saved from the portal of the tax office or sent by the supplier')} close={url({})}>
        <form action={loadFiles} className="space-y-3"><Field label={tx('Files')} required hint={tx('You can choose many at once. Invoices and despatch notes')}><input type="file" name="files" multiple required accept=".xml,text/xml,application/xml" className="input" /></Field>
          <Field label={tx('Arrived on')} hint={tx('The days to object run from this day. Left empty, from the date of the invoice')}><DateField name="received" max={today} /></Field><button className="btn-gold w-full">{tx('Load')}</button></form></SidePanel>}

      {sel && <SidePanel wide title={sel.vendor ?? sel.sender_name} sub={`${sel.number ?? ''} · ${fmtNum(sel.payable, 2)} ${sel.currency}`} close={url({})}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2"><Pill tone={left(sel).tone}>{left(sel).text}</Pill>{sel.open && <Pill tone={says(sel).tone}>{says(sel).text}</Pill>}{sel.invoice_id && <Link href={`/app/cost/invoices/${sel.invoice_id}`} className="text-[13px] text-gold hover:underline">{tx('Open the invoice in Cost')} →</Link>}{sel.twin && <Link href={`/app/cost/invoices/${sel.twin}`} className="text-[13px] text-gold hover:underline">{tx('Open the first one')} →</Link>}</div>
          <Props rows={[[tx('Sender'), sel.sender_name], [tx('Tax no.'), sel.sender_vkn], [tx('Invoice date'), fmtDay(sel.issue_date)], [tx('Arrived on'), fmtDay(sel.received_on)], [tx('Last day to object'), fmtDay(sel.object_by)], [tx('Scenario'), sel.scenario === 'TICARI' ? tx('Commercial') : tx('Basic')], ...(sel.order_ref ? [[tx('Order on it'), sel.order_ref] as [string, string]] : []), ...(sel.answer_note ? [[tx('Reason'), sel.answer_note] as [string, string]] : []),
            ...(sel.has_xml ? [[tx('File'), <a key="x" href={`/app/edoc/xml/${sel.id}?gelen=1`} className="text-gold hover:underline">{tx('Download the XML')}</a>] as [string, React.ReactNode]] : [])]} />
          {sel.open && can && (cost.has('maliyet.invoices.create') ? <Section title={tx('Compare and record')}><TakeForm key={sel.id} i={sel} projects={projects.live.map((p) => ({ id: p.id, name: p.name }))} vendors={vendors} sites={Object.fromEntries(projects.list.map((p) => [p.id, p.name]))} /></Section>
            : <p className="rounded-lg border border-border bg-canvas px-3 py-2 text-[13px]">{tx('You can object to it. Recording an invoice needs the right “Invoices: create”.')}</p>)}
          {sel.open && can && <details className="card" open={finding(sel).code === 'twin'}><summary className="cursor-pointer select-none px-4 py-3 text-[14px] font-semibold text-danger">{tx('Something is wrong: object')}</summary><div className="border-t border-border/70 p-4">
            {st(sel).state === 'late' && <p className="mb-3 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[13px]">{tx('The {n} days are over. A letter can still be sent, but the invoice counts as accepted: it is then for you to prove that it is wrong.', { n: days })}</p>}<Reason i={sel} /></div></details>}
          {st(sel).state === 'objected' && (sel.by_letter ? <div className="space-y-2"><p className="text-[13px] font-semibold">{tx('Text for the firm')}</p><pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-canvas p-3 font-sans text-[13px]">{objectionText(sel, sel.answer_note ?? '', days)}</pre><CopyText text={objectionText(sel, sel.answer_note ?? '', days)} label={tx('Copy the text')} />
            <p className="text-[12px] text-muted">{tx('Send it by registered e-mail, notary or registered letter, so that the date can be proved.')}</p></div> : <p className="text-[13px] text-muted">{tx('The refusal was sent through the e-invoice system.')}</p>)}
        </div></SidePanel>}
    </div>
  );
}
