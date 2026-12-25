import Link from 'next/link';
import { HandCoins, HelpCircle, PackageOpen, ReceiptText } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import CopyText from '@/components/CopyText';
import DateField from '@/components/DateField';
import { Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { amountInput, fmtDay, fmtMoney, fmtNum } from '@/lib/format';
import { sums } from '@/lib/money-sums';
import { returnLate, returnLetter, returnState, returnText, RET_STATE, RET_TONE, type Ret, type RetState } from '@/lib/returns';
import { loadReturnItems, loadReturns } from '@/lib/returns-server';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { askReturn, creditReturn, saveReturn, settleReturn, uncreditReturn } from './actions';

type SP = { v?: string; p?: string; id?: string };
const GROUPS: Record<string, RetState[]> = { money: ['money', 'paper', 'use'], decide: ['decide'], goods: ['goods'], done: ['done'] };
const nq = (n: number) => fmtNum(n, n % 1 ? 2 : 0);

/** What went back to a supplier: did the credit note come and was it used, did the goods come again. */
export default async function Returns({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive(), today = todayIst();
  const [all, projects, buying, cost] = await Promise.all([loadReturns(supabase), loadProjects(supabase), loadRights(supabase, 'procurement'), loadRights(supabase, 'maliyet')]);
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ v: sp.v, p: sp.p, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/procurement/returns${q ? `?${q}` : ''}`; };
  const list = all.filter((r) => !sp.p || r.project_id === sp.p).map((r) => ({ r, s: returnState(r), n: returnLate(r, today) })), of = (k: string) => list.filter((x) => GROUPS[k].includes(x.s));
  const sites = [...new Set(all.map((r) => r.project_id))].filter((x): x is string => !!x).map((id) => ({ id, name: projects.of(id)?.name ?? '—' })).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const sel = list.find((x) => x.r.doc_id === sp.id) ?? null, its = sel && Object.keys(GROUPS).find((k) => GROUPS[k].includes(sel.s)), view = GROUPS[sp.v ?? ''] ? sp.v! : its || Object.keys(GROUPS).find((k) => of(k).length) || 'money';
  const rows = [...of(view)].sort((a, b) => b.n - a.n || b.r.on_day.localeCompare(a.r.on_day)), owe = list.filter((x) => x.s === 'money'), use = list.filter((x) => x.s === 'use'), paper = list.filter((x) => x.s === 'paper'), late = of('goods').filter((x) => x.n > 0);
  const text = (x: (typeof rows)[number]) => <span className={`text-[12px] ${x.n > 0 ? 'text-danger' : 'text-muted'}`}>{returnText(x.r, today)}</span>;
  const worth = (r: Ret, s: RetState) => { const v = s === 'money' ? r.owed : s === 'paper' || s === 'use' ? r.credit_left ?? r.credit : s === 'done' ? r.worth : r.missing_value; return v === null || v === undefined ? '—' : `${fmtMoney(v)} ${r.currency ?? ''}`; };
  return (
    <div>
      <PageTitle title={tx('Goods that went back')} sub={tx('Damaged or wrong goods leave the store with a slip. This page follows what has to come back for them: the money on the invoice, the goods on the order.')}>
        {sites.length > 1 && <form className="flex items-center gap-2" data-nodraft>{sp.v && <input type="hidden" name="v" value={sp.v} />}<select name="p" defaultValue={sp.p ?? ''} aria-label={tx('Project')} className="input !w-56"><option value="">{tx('All projects')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select><button className="btn-ghost">{tx('Show')}</button></form>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Money to come back')} value={owe.length ? (owe.some((x) => x.r.owed) ? sums(owe.map((x) => ({ amount: x.r.owed, cur: x.r.currency })), 2) : owe.length) : 0} icon={HandCoins} tone={owe.some((x) => x.n) ? 'danger' : owe.length ? 'warn' : 'ok'} href={url({ v: 'money', id: '' })} sub={owe.length ? tx('{n} returns still stand on an invoice', { n: owe.length }) : tx('no return stands on an invoice')} />
          <Stat label={tx('Credit notes not used')} value={use.length + paper.length} icon={ReceiptText} tone={use.length + paper.length ? 'gold' : 'ok'} href={url({ v: 'money', id: '' })} sub={use.length ? tx('{a} to take off the next payment', { a: sums(use.map((x) => ({ amount: x.r.credit_left, cur: x.r.currency })), 2) }) : paper.length ? tx('waiting for approval') : tx('nothing to take off a payment')} />
          <Stat label={tx('Nobody decided')} value={of('decide').length} icon={HelpCircle} tone={of('decide').length ? 'warn' : 'ok'} href={url({ v: 'decide', id: '' })} sub={tx('do we want the goods again?')} />
          <Stat label={tx('Goods to come again')} value={of('goods').length} icon={PackageOpen} tone={late.length ? 'danger' : undefined} href={url({ v: 'goods', id: '' })} sub={late.length ? tx('{n} late', { n: late.length }) : tx('none of them is late')} />
        </StatGrid>
        <div className="card">
          <div className="px-2"><StatusTabs cur={view} href={(k) => url({ v: k, id: '' })} tabs={[{ k: 'money', l: tx('Money'), n: of('money').length, tone: owe.length ? 'danger' : 'muted' }, { k: 'decide', l: tx('To decide'), n: of('decide').length, tone: 'warn' }, { k: 'goods', l: tx('Goods to come'), n: of('goods').length, tone: 'info' }, { k: 'done', l: tx('Closed'), n: of('done').length, tone: 'ok' }]} /></div>
          {!rows.length ? <Empty title={view === 'money' ? tx('No money is waiting at a supplier') : view === 'decide' ? tx('Every return is decided') : tx('Nothing here')} /> : <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('What went back')}</th><th className="hidden sm:table-cell">{tx('Day')}</th><th className="hidden md:table-cell">{tx('Qty')}</th><th className="text-end">{view === 'goods' || view === 'decide' ? tx('Value of the goods') : view === 'done' ? tx('Value') : tx('Money')}</th><th className="hidden sm:table-cell">{tx('State')}</th></tr></thead>
            <tbody>{rows.slice(0, 150).map((x) => { const { r, s } = x; return (
              <tr key={r.doc_id} className={sel?.r.doc_id === r.doc_id ? 'bg-gold/10' : ''}>
                <td><Link href={url({ v: view, id: r.doc_id })} scroll={false} className="font-medium hover:underline">{r.item}{r.items > 1 ? ` ${tx('and {n} more items', { n: r.items - 1 })}` : ''}</Link><div className="text-[12px] text-muted">{[r.vendor, r.number, projects.of(r.project_id)?.name].filter(Boolean).join(' · ')}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 sm:hidden"><Pill tone={RET_TONE[s]}>{RET_STATE[s]}</Pill>{text(x)}</div></td>
                <td className="hidden whitespace-nowrap tabular-nums sm:table-cell">{fmtDay(r.on_day)}<div className="text-[12px] text-muted">{tx('{n} days ago', { n: dayDiff(r.on_day, today) })}</div></td>
                <td className="hidden whitespace-nowrap tabular-nums md:table-cell">{r.items > 1 ? tx('{n} materials', { n: r.items }) : `${nq(r.qty)} ${r.unit ?? ''}`}</td>
                <td className="whitespace-nowrap text-end tabular-nums">{worth(r, s)}</td>
                <td className="hidden sm:table-cell"><Pill tone={RET_TONE[s]}>{RET_STATE[s]}</Pill><div className="mt-0.5">{text(x)}</div></td>
              </tr>); })}</tbody></table></div>}
          {rows.length > 150 && <p className="border-t border-border/60 px-4 py-2 text-[12px] text-muted">{tx('The first {n} of {total} are listed.', { n: 150, total: rows.length })}</p>}
        </div>
      </div>
      {sel && <Panel r={sel.r} s={sel.s} />}
    </div>
  );

  async function Panel({ r, s }: { r: Ret; s: RetState }) {
    const change = buying.has('procurement.vendor_claims.change'), write = cost.has('maliyet.invoices.create'), decide = cost.has('maliyet.invoices.decide'), want = s === 'money' && r.owed !== null;
    const [lines, people, { data: org }, { data: bills }] = await Promise.all([loadReturnItems(supabase, r.doc_id), loadPeople(supabase), supabase.from('organizations').select('name').limit(1).maybeSingle(),
      s === 'use' && decide && r.vendor_id ? supabase.from('v_payables').select('id, ref, open_amount, due_date').eq('kind', 'invoice').eq('status', 'approved').eq('vendor_id', r.vendor_id).eq('currency', r.currency ?? '').gt('open_amount', 0).order('due_date', { nullsFirst: false }).order('id').limit(100) : Promise.resolve({ data: [] as any[] })]);
    const net = lines.reduce((a, l) => a + l.over * (l.price ?? 0), 0), short = r.credit !== null && r.value !== null ? r.value - r.credit : 0, by = r.credit_by && r.credit_by > today ? r.credit_by : addDays(today, 14), open = s === 'money' || s === 'goods' || s === 'decide';
    const letter = (lang: 'tr' | 'en') => returnLetter(r, lines, org?.name ?? '', by, lang);
    return (
      <SidePanel wide title={r.item} sub={[r.vendor, r.number].filter(Boolean).join(' · ')} close={url({ v: view, id: '' })} actions={<Link href={`/app/warehouse/${r.doc_id}`} className="btn-ghost">{tx('Store slip')}</Link>}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2"><Pill tone={RET_TONE[s]}>{RET_STATE[s]}</Pill><span className={`text-[13px] ${returnLate(r, today) ? 'text-danger' : 'text-muted'}`}>{returnText(r, today)}</span></div>
          <Props rows={[[tx('Went back on'), `${fmtDay(r.on_day)} · ${tx('{n} days ago', { n: dayDiff(r.on_day, today) })}`], [tx('Why'), r.why || '—'], [tx('Project'), projects.of(r.project_id)?.name ?? '—'],
            [tx('Order'), r.po_id ? <Link href={`/app/orders/${r.po_id}`} className="text-gold hover:underline">{r.po}</Link> : '—'], [tx('Their invoice'), r.bill_id ? <Link href={`/app/cost/invoices/${r.bill_id}`} className="text-gold hover:underline">{r.bill_no}</Link> : tx('none yet')],
            ...(r.asked ? [[tx('Asked them'), tx('{n} times, last on {d}', { n: r.asked, d: fmtDay(r.asked_on) })] as [string, string]] : []), ...(r.by_id ? [[tx('Followed by'), people.name(r.by_id)] as [string, string]] : [])]} />
          <Section title={tx('What went back')} pad={false}><div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Item')}</th><th className="text-end">{tx('Went back')}</th><th className="text-end">{tx('On their invoice')}</th><th className="text-end">{tx('Still ordered')}</th></tr></thead>
            <tbody>{lines.map((l, i) => <tr key={i}><td>{l.item}{l.price !== null && <div className="text-[12px] text-muted">{fmtMoney(l.price, 4)} {r.currency} / {l.unit}</div>}</td><td className="whitespace-nowrap text-end tabular-nums">{nq(l.qty)} {l.unit}</td><td className={`whitespace-nowrap text-end tabular-nums ${l.over ? 'text-danger' : 'text-muted'}`}>{l.over ? nq(l.over) : tx('no')}</td><td className="whitespace-nowrap text-end tabular-nums text-muted">{r.po_open && l.missing ? nq(l.missing) : tx('no')}</td></tr>)}</tbody></table></div></Section>

          {open && change && <Section title={tx('What do we want?')}><form key={`${s}${r.credit_by}${r.again}${r.again_by}`} action={saveReturn} className="grid items-start gap-3 sm:grid-cols-2"><input type="hidden" name="doc" value={r.doc_id} />
            {s === 'money' && <Field label={tx('Their credit note by')} hint={r.claim_id ? tx('stands among the claims against the supplier') : tx('becomes a claim against the supplier')}><DateField name="credit_by" min={r.on_day} defaultValue={r.credit_by ?? undefined} /></Field>}
            {r.po_open && r.missing > 0 && <><Field label={tx('Do the goods come again?')}><select name="again" defaultValue={r.again ?? ''} className="input"><option value="">{tx('not decided')}</option><option value="yes">{tx('Yes, send them again')}</option><option value="no">{tx('No, we do without them')}</option></select></Field><Field label={tx('Expected on')}><DateField name="again_by" min={r.on_day} defaultValue={r.again_by ?? undefined} /></Field></>}
            <Field label={tx('Note')} wide><input name="note" maxLength={500} defaultValue={r.note ?? ''} className="input" /></Field>
            <div className="sm:col-span-2"><button className={s === 'money' && r.credit_by ? 'btn-ghost' : 'btn-gold'}>{tx('Save')}</button></div></form>
            {r.again === 'no' && r.po_open && <p className="mt-3 border-t border-border/60 pt-3 text-[13px]">{tx('The order still waits for these goods.')} <Link href={`/app/procurement/closing?v=rest&id=${r.po_id}`} className="text-gold hover:underline">{tx('Lower the order')}</Link></p>}</Section>}

          {want && write && <Section title={tx('The credit note is here')} sub={tx('In countries where the buyer writes a return invoice, enter ours. It goes among the invoices with a minus and takes the usual approval.')}><form action={creditReturn} className="grid items-start gap-3 sm:grid-cols-2"><input type="hidden" name="doc" value={r.doc_id} />
            <Field label={tx('Number')} required><input name="no" required maxLength={60} className="input" /></Field><Field label={tx('Day')} required><DateField name="on" required min={r.on_day} max={today} defaultValue={today} /></Field>
            <Field label={`${tx('Net')} (${r.currency})`} required><input name="net" required inputMode="decimal" defaultValue={amountInput(Math.round(net * 100) / 100)} className="input text-end" /></Field><Field label={`${tx('VAT')} (${r.currency})`}><input name="vat" inputMode="decimal" defaultValue={amountInput(Math.round((r.owed! - net) * 100) / 100)} className="input text-end" /></Field>
            <div className="sm:col-span-2"><button className={r.credit_by ? 'btn-gold' : 'btn-ghost'}>{tx('Enter the credit note')}</button></div></form></Section>}

          {r.credit_id && <Section title={tx('Credit note')}><Props rows={[[tx('Number'), <Link key="n" href={`/app/cost/invoices/${r.credit_id}`} className="text-gold hover:underline">{r.credit_no}</Link>], [tx('Day'), fmtDay(r.credit_on)], ...(r.credit !== null ? [[tx('Amount with VAT'), `${fmtMoney(r.credit)} ${r.currency}`] as [string, string], [tx('Not used yet'), `${fmtMoney(r.credit_left)} ${r.currency}`] as [string, string]] : [])]} />
            {short > 1 && <div className="mt-3 border-t border-border/60 pt-3"><p className="text-[13px] text-warn">{tx('The credit note is {a} lower than what stood on the invoice.', { a: `${fmtMoney(short)} ${r.currency}` })}</p>{change && !r.closed_on ? <form action={saveReturn} className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"><input type="hidden" name="doc" value={r.doc_id} /><Field label={tx('Why do we leave it at that?')}><input name="short_why" maxLength={300} defaultValue={r.short_why ?? ''} className="input" /></Field><button className="btn-ghost">{tx('Save')}</button></form> : r.short_why && <p className="text-[13px] text-muted">{r.short_why}</p>}</div>}
            {s === 'paper' && <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border/60 pt-3"><Link href={`/app/cost/invoices/${r.credit_id}`} className="btn-gold">{tx('Open it for approval')}</Link>{write && <form action={uncreditReturn}><input type="hidden" name="doc" value={r.doc_id} /><ConfirmButton className="text-[13px] text-danger hover:underline" title={tx('Take the credit note out again?')} message={tx('It is deleted from the invoices. The return waits for a credit note again.')} confirmLabel={tx('Take it out')}>{tx('It was entered wrongly')}</ConfirmButton></form>}</div>}</Section>}

          {s === 'use' && decide && <Section title={tx('How does the money come back?')}><form action={settleReturn} className="grid items-start gap-3 sm:grid-cols-2"><input type="hidden" name="doc" value={r.doc_id} />
            <Field label={tx('How')}><select name="how" defaultValue={bills?.length ? 'payment' : 'refund'} className="input">{!!bills?.length && <option value="payment">{tx('Take it off an open invoice')}</option>}<option value="refund">{tx('They paid it to our bank')}</option></select></Field>
            {bills?.length ? <Field label={tx('Which invoice?')} hint={tx('only when it is taken off')}><select name="invoice" className="input">{bills.map((b: any) => <option key={b.id} value={b.id}>{b.ref} · {fmtMoney(b.open_amount)} {r.currency}{b.due_date ? ` · ${fmtDay(b.due_date)}` : ''}</option>)}</select></Field> : <p className="self-end pb-2 text-[12px] text-muted">{tx('We owe this supplier no approved invoice in this currency.')}</p>}
            <Field label={tx('Day')}><DateField name="on" min={r.credit_on ?? undefined} max={today} defaultValue={today} /></Field><div className="self-end"><button className="btn-gold">{tx('Settle it')}</button></div></form></Section>}

          {open && r.vendor && (s !== 'decide') && <details className="card p-4"><summary className="cursor-pointer text-[13px] font-semibold">{tx('Ready text for the supplier')}</summary><pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-canvas p-3 font-sans text-[13px]">{letter('tr')}</pre><div className="mt-3 flex flex-wrap items-center gap-2"><CopyText text={letter('tr')} label={tx('Copy in Turkish')} /><CopyText text={letter('en')} label={tx('Copy in English')} />{change && <form action={askReturn}><input type="hidden" name="doc" value={r.doc_id} /><button className="btn-ghost">{tx('Asked them today')}</button></form>}</div></details>}
        </div>
      </SidePanel>
    );
  }
}
