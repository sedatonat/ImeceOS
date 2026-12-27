import Link from 'next/link';
import { CheckCheck, FileClock, Hourglass, Scissors } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import CopyText from '@/components/CopyText';
import DateField from '@/components/DateField';
import { Bar, Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, StatusTabs, type Tone } from '@/components/ui';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { CLOSE_GROUP, CLOSE_GROUPS, CLOSE_REASON, CLOSE_TEXT, closeGroup, followed, idleDays, type CloseGroup, type OpenOrder } from '@/lib/closing';
import { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { sums } from '@/lib/money-sums';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { percent } from '@/lib/supply-chain';
import { todayIst } from '@/lib/day';
import { loadOpenOrders } from '@/lib/supply-gaps-server';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { closeMany, closeShort, followUp } from './actions';

type SP = { v?: string; p?: string; id?: string };
const TONE: Record<CloseGroup, Tone> = { ready: 'ok', rest: 'gold', invoice: 'warn', silent: 'danger', running: 'muted' };
const nq = (n: number) => fmtNum(n, n % 1 ? 2 : 0);

/** Approved orders that stay open after the work is over: they keep money tied up in the budget and hide the ones that are really late. */
export default async function Closing(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst();
  const [all, rights, projects, people] = await Promise.all([loadOpenOrders(supabase), loadRights(supabase, 'procurement'), loadProjects(supabase), loadPeople(supabase)]);
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ v: sp.v, p: sp.p, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/procurement/closing${q ? `?${q}` : ''}`; };
  const list = all.filter((o) => !sp.p || o.project_id === sp.p).map((o) => ({ ...o, group: closeGroup(o, today) })), of = (g: CloseGroup) => list.filter((o) => o.group === g), sites = [...new Set(all.map((o) => o.project_id))].map((id) => ({ id, name: projects.of(id)?.name ?? '—' })).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const view = CLOSE_GROUPS.find((g) => g === sp.v) ?? 'ready', rows = [...of(view)].sort((a, b) => idleDays(b, today) - idleDays(a, today)), close = rights.has('procurement.po.change'), cut = rights.has('procurement.po.short_close'), held = [...of('rest'), ...of('silent')], quiet = of('silent').filter((o) => !followed(o, today));
  const sel = list.find((o) => o.id === sp.id) ?? null, lines = sel ? await loadLines(sel.id) : [], back = url({ id: sel?.id });
  const share = (o: OpenOrder) => <span className="flex items-center gap-2"><span className="w-16"><Bar value={(o.share ?? 0) * 100} tone={(o.share ?? 0) >= 1 ? 'ok' : 'gold'} h={6} /></span><span className="tabular-nums">{percent(Math.floor((o.share ?? 0) * 100))}</span></span>;
  const says = (o: OpenOrder & { group: CloseGroup }) => o.group === 'invoice' ? (o.waits ? tx('receipt awaits approval') : o.open_bills ? tx('{n} invoices not approved', { n: o.open_bills }) : tx('{n} lines not invoiced', { n: o.unbilled })) : o.group === 'ready' ? tx('finished {n} days ago', { n: idleDays(o, today) }) : o.last_on ? (o.service ? tx('last invoice {n} days ago', { n: idleDays(o, today) }) : tx('last goods {n} days ago', { n: idleDays(o, today) })) : tx('due {n} days ago', { n: idleDays(o, today) });
  const cells = (o: OpenOrder & { group: CloseGroup }) => <>
    <span className="min-w-0"><b className="block truncate font-medium">{o.title}</b><span className="block truncate text-[12px] text-muted">{[o.vendor, o.number, projects.of(o.project_id)?.name].filter(Boolean).join(' · ')}</span></span>
    <span className="hidden text-[12px] lg:block">{share(o)}</span>
    <span className="text-end tabular-nums">{o.group === 'invoice' ? (o.unbilled_worth ? `${fmtNum(o.unbilled_worth, 0)} ${o.cur}` : '—') : o.group === 'ready' ? (o.worth === null ? '—' : `${fmtNum(o.worth, 0)} ${o.cur}`) : o.open_worth === null ? '—' : `${fmtNum(o.open_worth, 0)} ${o.cur}`}</span>
    <span className="max-lg:col-span-2 lg:text-end"><Pill tone={TONE[o.group]}>{says(o)}</Pill>{o.group === 'silent' && <span className={`mt-0.5 block text-[12px] ${followed(o, today) ? 'text-muted' : 'text-danger'}`}>{o.note_on ? tx('last note {d}', { d: fmtDay(o.note_on) }) : tx('nobody wrote about it')}</span>}</span></>;
  const grid = 'grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 lg:grid-cols-[minmax(0,1fr)_120px_150px_200px]';
  return (
    <div>
      <PageTitle title={tx('Orders to close')} sub={tx('An order that stays open after its goods came keeps money tied up in the budget and hides the ones that are really late.')}>
        {sites.length > 1 && <form className="flex items-center gap-2" data-nodraft>{sp.v && <input type="hidden" name="v" value={sp.v} />}<select name="p" defaultValue={sp.p ?? ''} aria-label={tx('Project')} className="input !w-56"><option value="">{tx('All projects')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select><button className="btn-ghost">{tx('Show')}</button></form>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Ready to close')} value={of('ready').length} icon={CheckCheck} tone={of('ready').length ? 'ok' : undefined} href={url({ v: undefined, id: undefined })} sub={tx('came in full, invoiced in full')} />
          <Stat label={tx('Money held for nothing')} value={held.length} icon={Scissors} tone={held.length ? 'warn' : 'ok'} href={url({ v: 'rest', id: undefined })} sub={held.some((o) => o.open_worth) ? sums(held.map((o) => ({ amount: o.open_worth, cur: o.cur })), 2) : tx('orders whose rest may never come')} />
          <Stat label={tx('Waiting for a paper')} value={of('invoice').length} icon={FileClock} tone={of('invoice').length ? 'warn' : 'ok'} href={url({ v: 'invoice', id: undefined })} sub={tx('goods are here, invoice or approval is not')} />
          <Stat label={tx('Nobody asks')} value={quiet.length} icon={Hourglass} tone={quiet.length ? 'danger' : 'ok'} href={url({ v: 'silent', id: undefined })} sub={tx('late for over 30 days, no note in 14 days')} />
        </StatGrid>
        <div className="card">
          <div className="px-2"><StatusTabs cur={view} href={(k) => url({ v: k === 'ready' ? undefined : k, id: undefined })} tabs={CLOSE_GROUPS.map((g) => ({ k: g, l: CLOSE_GROUP[g], n: of(g).length, tone: TONE[g] }))} /></div>
          <p className="px-4 pt-3 text-[12px] text-muted">{CLOSE_TEXT[view]}</p>
          {!rows.length ? <Empty title={view === 'ready' ? tx('No order is waiting to be closed') : tx('Nothing here')} />
            : view === 'ready' && close ? <form action={closeMany}>
              <ul className="mt-2 divide-y divide-border/60">{rows.map((o) => <li key={o.id}><div className="flex items-center gap-3 px-4 py-2.5 text-[13px] hover:bg-surface-2/50"><input type="checkbox" name="order" value={o.id} defaultChecked aria-label={o.number} /><Link href={url({ id: o.id })} scroll={false} className={`grid min-w-0 flex-1 ${grid}`}>{cells(o)}</Link></div></li>)}</ul>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-4 py-3"><span className="text-[12px] text-muted">{tx('Untick the ones that should stay open. A closed order is not opened again.')}</span><ConfirmButton className="btn-gold" title={tx('Close the ticked orders?')} message={tx('They are only closed when nothing is open on them. This cannot be undone.')} confirmLabel={tx('Close them')}>{tx('Close the ticked ones')}</ConfirmButton></div></form>
            : <ul className="mt-2 divide-y divide-border/60">{rows.map((o) => <li key={o.id}><Link href={url({ id: o.id })} scroll={false} className={`grid ${grid} px-4 py-2.5 text-[13px] hover:bg-surface-2/50 ${sel?.id === o.id ? 'bg-gold/10' : ''}`}>{cells(o)}</Link></li>)}</ul>}
        </div>
      </div>

      {sel && <SidePanel wide title={sel.title} sub={[sel.number, sel.vendor, projects.of(sel.project_id)?.name].filter(Boolean).join(' · ')} close={url({ id: undefined })} actions={<Link href={`/app/orders/${sel.id}`} className="btn-ghost">{tx('Order')}</Link>}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2"><Pill tone={TONE[sel.group]}>{says(sel)}</Pill><span className="text-[13px] text-muted">{CLOSE_TEXT[sel.group]}</span></div>
          <Props rows={[[tx('Delivery date'), fmtDay(sel.due)], sel.service ? [tx('Last invoice'), sel.last_on ? fmtDay(sel.last_on) : tx('none yet')] : [tx('Last goods'), sel.last_on ? fmtDay(sel.last_on) : tx('nothing came')], [tx('Buyer'), people.name(sel.buyer)], ...(sel.worth === null ? [] : [[tx('Order value'), `${fmtNum(sel.worth, 0)} ${sel.cur}`], [tx('Not delivered'), `${fmtNum(sel.open_worth ?? 0, 0)} ${sel.cur}`]] as [string, string][]), ...(sel.note ? [[tx('Last note'), `${fmtDay(sel.note_on)}: ${sel.note}`] as [string, string]] : []), ...(sel.next_on ? [[tx('Look again on'), fmtDay(sel.next_on)] as [string, string]] : [])]} />
          <Section title={tx('Lines')} n={lines.length} pad={false}><ul className="divide-y divide-border/60">{lines.map((l) => { const left = Math.max(l.qty - l.got, 0), bill = Math.max(l.got - l.billed, 0); return (
            <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]"><span className="min-w-0"><span className="block truncate">{l.description}</span><span className="block text-[12px] text-muted">{l.service ? tx('{a} of {b} {u} invoiced', { a: nq(l.got), b: nq(l.qty), u: l.unit ?? '' }) : tx('{a} of {b} {u} came', { a: nq(l.got), b: nq(l.qty), u: l.unit ?? '' })}</span></span>
              <span className="shrink-0 text-end">{left > 0 ? <Pill tone="gold">{l.service ? tx('{n} {u} not invoiced', { n: nq(left), u: l.unit ?? '' }) : tx('{n} {u} missing', { n: nq(left), u: l.unit ?? '' })}</Pill> : bill > 0 ? <Pill tone="warn">{tx('{n} {u} not invoiced', { n: nq(bill), u: l.unit ?? '' })}</Pill> : <Pill tone="ok">{l.service ? tx('invoiced in full') : tx('came in full')}</Pill>}</span></li>); })}</ul></Section>
          {sel.group === 'ready' && close && <form action={closeMany}><input type="hidden" name="order" value={sel.id} /><ConfirmButton className="btn-gold" title={tx('Close this order?')} message={tx('They are only closed when nothing is open on them. This cannot be undone.')} confirmLabel={tx('Close it')}>{tx('Close it')}</ConfirmButton></form>}
          {(sel.group === 'rest' || sel.group === 'silent') && cut && <Section title={tx('The rest will not come')} sub={tx('The order is lowered to what came and closed; the money that was held is free again')}><form action={closeShort} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="back" value={url({ id: undefined })} />
            <Field label={tx('Reason')} required><select name="reason" required defaultValue="" className="input"><option value="" disabled>{tx('Choose')}</option>{Object.entries(CLOSE_REASON).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field><Field label={tx('Note')}><input name="note" maxLength={300} className="input" /></Field>
            <div className="sm:col-span-2"><ConfirmButton className="btn-gold" title={tx('Cancel the rest and close the order?')} message={tx('The quantities go down to what came. The old order stays readable as a revision, but it is not opened again.')} confirmLabel={tx('Cancel the rest')}>{tx('Cancel the rest and close')}</ConfirmButton></div></form></Section>}
          {sel.group === 'invoice' && sel.unbilled > 0 && <Section title={tx('Ask for the invoice')} sub={tx('A ready text for the supplier; paste it into your message')}><p className="whitespace-pre-line rounded-lg border border-border bg-surface-2/50 px-3 py-2 text-[13px]">{letter(sel)}</p><div className="mt-3"><CopyText text={letter(sel)} label={tx('Copy the text')} /></div></Section>}
          {sel.group !== 'ready' && close && <Section title={tx('What did the supplier say?')} sub={tx('The note also stands in the follow-up list of the order')}><form action={followUp} data-reset className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_170px_auto]"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="back" value={back} />
            <Field label={tx('Note')} required><input name="body" required maxLength={1000} className="input" /></Field><Field label={tx('Look again on')}><DateField name="next_on" min={today} defaultValue={addDays(today, 7)} /></Field><button className="btn-ghost">{tx('Save')}</button></form></Section>}
          {sel.due && dayDiff(sel.due, today) > 0 && sel.group !== 'ready' && <p className="text-[12px] text-muted">{tx('The delivery date passed {n} days ago.', { n: dayDiff(sel.due, today) })}</p>}
        </div></SidePanel>}
    </div>
  );

  function letter(o: OpenOrder) {
    const open = lines.filter((l) => l.got - l.billed > 1e-6).map((l) => `- ${l.description}: ${nq(l.got - l.billed)} ${l.unit ?? ''}`.trim()).join('\n');
    return tx('Hello,\nthe goods below of our order {o} have arrived, but we have not received their invoice yet:\n{l}\nPlease send the invoice and write our order number on it. Thank you.', { o: o.number, l: open });
  }
  async function loadLines(id: string) {
    const { data } = await supabase.from('po_lines').select('id, item_no, description, qty, unit, material_type').eq('po_id', id).eq('deleted', false).order('item_no').limit(500), ids = (data ?? []).map((l) => l.id);
    if (!ids.length) return [];
    const [stock, bills] = await Promise.all([supabase.from('inventory_summary').select('po_line_id, received, vendor_returned').in('po_line_id', ids), supabase.from('invoice_lines').select('po_line_id, qty').in('po_line_id', ids).limit(1000)]);
    const sum = (rows: any[] | null, f: (r: any) => number) => { const m = new Map<string, number>(); for (const r of rows ?? []) m.set(r.po_line_id, (m.get(r.po_line_id) ?? 0) + f(r)); return m; };
    const got = sum(stock.data, (r) => Number(r.received) - Number(r.vendor_returned)), billed = sum(bills.data, (r) => Number(r.qty));
    return (data ?? []).map((l) => { const service = l.material_type === 'service', b = billed.get(l.id) ?? 0; return { ...l, service, qty: Number(l.qty), got: service ? b : got.get(l.id) ?? 0, billed: b }; });
  }
}
