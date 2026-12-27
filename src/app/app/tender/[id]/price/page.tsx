import Link from 'next/link';
import { notFound } from 'next/navigation';
import ConfirmButton from '@/components/ConfirmButton';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Section, SidePanel, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { rateFn } from '@/lib/cost';
import { fmtDay, fmtNum, fmtMoney } from '@/lib/format';
import { factorOf, heavyItems, isPriced, offerLine, offerTotal, searchWords, SOURCE, totalsOf, unitCost } from '@/lib/tender';
import { earlierLike, type Earlier } from '@/lib/bid-held';
import { loadItems, loadKnown, loadTender, loadTenders, tenderRights } from '@/lib/tender-server';
import { loadProjectNames } from '@/lib/claims-server';
import { numberInput } from '@/lib/number';
import { tx } from '@/lib/tx';
import { copyPrices, pasteBill, removeItem, saveRates, useTotal } from '../../actions';
import { short } from '../../parts';
import ItemForm, { type Own, type Paid } from './ItemForm';

/** Columns that a phone leaves out; the same numbers stand under the description there. */
const WIDE = 'hidden md:table-cell';
const SHOW = 300;

/** The bill of a tender: what each line costs us, what it is offered for, with our own production and past purchases beside it. */
export default async function Price(props: { params: Promise<{ id: string }>; searchParams: Promise<{ line?: string; paste?: string; f?: string; s?: string; w?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase } = await requireActive();
  const t = await loadTender(supabase, params.id);
  if (!t) notFound();
  const at = `/app/tender/${t.id}`, here = `${at}/price`;
  const [items, can, works] = await Promise.all([loadItems(supabase, t.id), tenderRights(supabase), supabase.from('work_items').select('code, name').order('code').limit(2000)]);
  const sum = totalsOf(items, t), offer = offerTotal(items, t), heavy = heavyItems(items, t), closed = !['lead', 'preparing'].includes(t.stage), edit = can.price && !closed;
  const f = searchParams.f === 'empty' || searchParams.f === 'heavy' ? searchParams.f : '', list = items.filter((i) => (f === 'empty' ? !isPriced(i) : f === 'heavy' ? heavy.has(i.id) : true)), shown = list.slice(0, SHOW);
  const line = items.find((i) => i.id === searchParams.line), at2 = line ? items.findIndex((i) => i.id === line.id) : -1, next = line ? items.slice(at2 + 1).concat(items.slice(0, at2)).find((i) => !isPriced(i)) : undefined;
  const open = edit && (line || searchParams.line === 'new');

  // Beside an open line: how long this work took us, and what we paid for something like it.
  let own: Own[] = [], paid: Paid[] = [], earlier: Earlier[] = []; const work = searchParams.w ?? line?.work_code ?? '', words = searchParams.s ?? (line ? searchWords(line.description) : '');
  if (open) {
    const parent = work.includes('.') ? work.slice(0, work.lastIndexOf('.')) : '';
    const [a, b, projects, rate] = await Promise.all([work ? supabase.rpc('td_own_rates', { p_work: work }) : { data: [] }, words ? supabase.rpc('td_past_prices', { p_search: words }) : { data: [] }, loadProjectNames(supabase), rateFn(supabase)]);
    const up = !(a.data ?? []).length && parent ? (await supabase.rpc('td_own_rates', { p_work: parent })).data ?? [] : [];
    own = [...(a.data ?? []), ...up].map((r: any) => ({ project: projects.of(r.project_id)?.name ?? '—', unit: r.unit, qty: Number(r.qty), per: Number(r.per_unit), from: fmtDay(r.first_day), to: fmtDay(r.last_day), code: up.length ? parent : work }));
    const to = rate(t.currency);
    if (line) earlier = earlierLike(line, (await loadKnown(supabase)).filter((k) => k.tender !== t.id));
    paid = (b.data ?? []).map((r: any) => ({ id: r.id, what: r.description, po_id: r.po_id, po: r.po_number, vendor: r.vendor, on: fmtDay(r.bought_on), unit: r.unit, price: Number(r.unit_price), currency: r.currency, here: to ? (Number(r.unit_price) * rate(r.currency)) / to : null }));
  }
  const parts = [{ v: sum.labour, c: 'bg-gold', l: tx('Labour') }, { v: sum.material, c: 'bg-ok', l: tx('Material') }, { v: sum.machine, c: 'bg-muted', l: tx('Machine') }, { v: sum.subcontract, c: 'bg-warn', l: tx('Subcontractor') }, { v: sum.overhead + sum.risk, c: 'bg-gold/45', l: tx('General costs and risk') }, { v: sum.profit, c: 'bg-ink', l: tx('Profit') }].filter((p) => p.v > 0);
  const others = open || searchParams.paste ? [] : (edit && sum.unpriced ? (await loadTenders(supabase)).filter((x) => x.id !== t.id && x.items > x.unpriced && x.currency === t.currency) : []);
  let section: string | null = null;
  return (
    <div>
      <PageHead title={tx('Bill and price')} back={{ href: at, label: t.title }} meta={<><span>{t.client}</span><span>{tx('{n} lines', { n: items.length })}</span></>}>
        {edit && <Link href={`${here}?paste=1`} scroll={false} className={items.length ? 'btn-ghost' : 'btn-gold'}>{tx('Paste from Excel')}</Link>}
        {edit && <Link href={`${here}?line=new`} scroll={false} className="btn-ghost">{tx('Add a line')}</Link>}
        {!!items.length && <Link href={`${at}/print`} className="btn-ghost">{tx('The offer on paper')}</Link>}
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        {closed && !!items.length && <p className="rounded-lg border border-border bg-surface-2/60 px-3 py-2 text-[13px] text-muted">{tx('The bid has been given; the bill is kept as it was.')}</p>}
        {!items.length ? <div className="card"><Empty title={tx('No bill yet')} text={tx('Copy the rows of the client’s Excel file and paste them here; number, description, unit and quantity are recognised by themselves.')} action={edit ? <Link href={`${here}?paste=1`} scroll={false} className="btn-gold">{tx('Paste from Excel')}</Link> : undefined} /></div> : <>
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <section className="card ink p-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div><p className="text-[12px] text-muted">{sum.unpriced ? tx('The offer so far, {n} lines have no price', { n: sum.unpriced }) : tx('The offer')}</p><p className="mt-1 text-[34px] font-semibold leading-none tabular-nums">{fmtNum(offer, 0)} <span className="text-[15px] font-normal text-muted">{t.currency}</span></p>
                  <p className="mt-2 text-[13px] text-muted">{tx('Our cost {c}, profit {p}', { c: short(sum.cost, t.currency), p: short(sum.profit, t.currency) })}{t.duration_days && sum.hours ? ` · ${tx('about {n} people on an average day', { n: fmtNum(sum.hours / (t.duration_days * (6 / 7)) / 9, 0) })}` : ''}</p></div>
                {edit && offer > 0 && Math.abs(Number(t.amount ?? 0) - offer) >= 1 && <form action={useTotal}><input type="hidden" name="id" value={t.id} /><button className="btn-gold">{tx('Use as our offer')}</button><p className="mt-1 text-end text-[11px] text-muted">{tx('now {v}', { v: short(t.amount, t.currency) })}</p></form>}
              </div>
              <div className="track mt-5 flex h-3.5 gap-px overflow-hidden rounded-full">{parts.map((p) => <span key={p.l} title={p.l} className={p.c} style={{ width: `${(p.v / (sum.bid || 1)) * 100}%` }} />)}</div>
              <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">{parts.map((p) => <span key={p.l} className="flex items-center gap-1.5"><i className={`h-2.5 w-2.5 rounded-full ${p.c}`} />{p.l} <b className="font-medium text-ink">{tx('{n}%', { n: fmtNum((p.v / (sum.bid || 1)) * 100, 0) })}</b></span>)}</p>
            </section>
            <Section title={tx('On top of the direct cost')} sub={tx('1 of direct cost is offered for {k}', { k: fmtNum(factorOf(t), 3) })}>
              <form action={saveRates} className="grid grid-cols-2 gap-3"><input type="hidden" name="id" value={t.id} />
                <Field label={tx('One man-hour ({c})', { c: t.currency })}><input name="labour_rate" inputMode="decimal" disabled={!edit} defaultValue={numberInput(t.labour_rate)} className="input" /></Field>
                <Field label={tx('General costs (%)')}><input name="overhead_pct" inputMode="decimal" disabled={!edit} defaultValue={numberInput(t.overhead_pct)} className="input" /></Field>
                <Field label={tx('Risk (%)')}><input name="risk_pct" inputMode="decimal" disabled={!edit} defaultValue={numberInput(t.risk_pct)} className="input" /></Field>
                <Field label={tx('Profit (%)')}><input name="profit_pct" inputMode="decimal" disabled={!edit} defaultValue={numberInput(t.profit_pct)} className="input" /></Field>
                {edit && <button className="btn-ghost col-span-2">{tx('Save')}</button>}</form>
            </Section>
          </div>
          {!!others.length && <form action={copyPrices} className="card flex flex-wrap items-center gap-2 p-3 text-[13px]"><input type="hidden" name="id" value={t.id} /><span className="text-muted">{tx('Fill the lines without a price from an earlier bill:')}</span><select name="from" className="input !w-72" aria-label={tx('Earlier bill')}>{others.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select><button className="btn-ghost">{tx('Copy prices')}</button></form>}
          <StatusTabs cur={f} href={(k) => (k ? `${here}?f=${k}` : here)} tabs={[{ k: '', l: tx('All lines'), n: items.length }, { k: 'heavy', l: tx('Lines that carry 80% of the price'), n: heavy.size }, { k: 'empty', l: tx('Without a price'), n: sum.unpriced, tone: sum.unpriced ? 'warn' : undefined }]} />
          <section className="card overflow-x-auto"><table className="tbl min-w-full">
            <thead><tr><th>{tx('No.')}</th><th>{tx('Description')}</th><th className={WIDE}>{tx('Unit')}</th><th className={`num ${WIDE}`}>{tx('Quantity')}</th><th className={`num ${WIDE}`}>{tx('Our unit cost')}</th><th className={`num ${WIDE}`}>{tx('Offered unit price')}</th><th className="num">{tx('Offered amount')}</th></tr></thead>
            <tbody>{shown.map((i) => { const o = offerLine(i, t), head = i.section !== section && i.section; section = i.section; const share = offer ? (o.amount / offer) * 100 : 0; return [
              head ? <tr key={`${i.id}s`}><td colSpan={7} className="!bg-surface-2/60 text-[12px] font-semibold">{i.section}</td></tr> : null,
              <tr key={i.id} className={line?.id === i.id ? 'bg-gold/10' : undefined}><td className="whitespace-nowrap text-muted">{i.code}</td>
                <td className="md:min-w-[260px]">{edit ? <Link href={`${here}?line=${i.id}${f ? `&f=${f}` : ''}`} scroll={false} className="font-medium hover:text-gold">{i.description}</Link> : <span className="font-medium">{i.description}</span>}<span className="block text-[11px] tabular-nums text-muted md:hidden">{fmtNum(i.qty, 2)} {i.unit}{isPriced(i) && ` × ${fmtMoney(o.price)}`}</span><span className="block text-[11px] text-muted">{isPriced(i) ? [i.work_code, i.source && SOURCE[i.source], i.source_note].filter(Boolean).join(' · ') : <span className="text-warn">{tx('no price yet')}</span>}</span></td>
                <td className={WIDE}>{i.unit}</td><td className={`num ${WIDE}`}>{fmtNum(i.qty, 2)}</td><td className={`num ${WIDE}`}>{isPriced(i) ? fmtMoney(unitCost(i, t)) : '—'}</td><td className={`num ${WIDE}`}>{isPriced(i) ? fmtMoney(o.price) : '—'}</td>
                <td className="num whitespace-nowrap">{isPriced(i) ? <>{fmtNum(o.amount, 0)}<span className="mt-1 block h-1 w-full"><i className="ms-auto block h-1 rounded-full bg-gold/70" style={{ width: `${Math.min(100, share * 4)}%` }} /></span></> : '—'}</td></tr>]; })}</tbody>
            <tfoot><tr><td className="text-end font-semibold" colSpan={2}>{tx('Total')}</td><td colSpan={4} className={WIDE} /><td className="num font-semibold">{fmtNum(offer, 0)}</td></tr></tfoot>
          </table></section>
          {list.length > SHOW && <p className="text-[12px] text-muted">{tx('The first {a} of {b} lines are shown; use the tabs above to narrow the list.', { a: SHOW, b: list.length })}</p>}
        </>}
      </div>
      {searchParams.paste && edit && (
        <SidePanel title={tx('Paste the bill')} sub={tx('Copy the rows in Excel, with their titles, and paste them below.')} close={here}>
          <form action={pasteBill} className="grid gap-3" data-nodraft><input type="hidden" name="id" value={t.id} />
            <textarea name="bill" required rows={16} className="input font-mono text-[12px]" placeholder={tx('No.\tDescription\tUnit\tQuantity')} aria-label={tx('Rows of the bill')} />
            <p className="text-[12px] text-muted">{tx('A row with text only becomes the title of the lines below it. Prices in the file are not read.')}</p>
            <button className="btn-gold">{tx('Add the lines')}</button></form>
        </SidePanel>)}
      {open && (
        <SidePanel wide title={line ? line.description : tx('New line')} sub={line?.section ?? undefined} close={f ? `${here}?f=${f}` : here} actions={line ? <form action={removeItem}><input type="hidden" name="row_id" value={line.id} /><input type="hidden" name="id" value={t.id} /><input type="hidden" name="back" value={here} /><ConfirmButton className="btn-ghost text-danger" title={tx('Delete this line?')} message={line.description}>{tx('Delete')}</ConfirmButton></form> : undefined}>
          <ItemForm key={line?.id ?? 'new'} tender={t.id} item={line ?? null} rates={{ labour_rate: t.labour_rate, overhead_pct: t.overhead_pct, risk_pct: t.risk_pct, profit_pct: t.profit_pct }} currency={t.currency} works={(works.data ?? []) as { code: string; name: string }[]} own={own} paid={paid} earlier={earlier} words={words} work={work} next={next?.id ?? null} at={here} />
        </SidePanel>)}
    </div>
  );
}
