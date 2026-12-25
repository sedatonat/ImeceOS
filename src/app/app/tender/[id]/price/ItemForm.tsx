'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Field } from '@/components/ui';
import { fmtNum, fmtMoney, pctText } from '@/lib/format';
import { numberInput, parseNumber } from '@/lib/number';
import type { Earlier } from '@/lib/bid-held';
import { factorOf, median, sameUnit, SOURCE, unitCost, type Item, type Rates } from '@/lib/tender';
import { tx, uiLang } from '@/lib/tx';
import { saveItem } from '../../actions';

export type Own = { project: string; unit: string; qty: number; per: number; from: string; to: string; code: string };
export type Paid = { id: string; what: string; po_id: string; po: string; vendor: string | null; on: string; unit: string | null; price: number; currency: string; here: number | null };

/** One line of the bill. The right side shows what this work took us before and what we paid; one press puts it into the line. */
export default function ItemForm({ tender, item, rates, currency, works, own, paid, earlier, words, work, next, at }: { tender: string; item: Item | null; rates: Rates; currency: string; works: { code: string; name: string }[]; own: Own[]; paid: Paid[]; earlier: Earlier[]; words: string; work: string; next: string | null; at: string }) {
  const router = useRouter(), lang = uiLang(), show = (v: number | null | undefined) => numberInput(v === null || v === undefined ? v : Math.round(Number(v) * 1e4) / 1e4).replace('.', lang === 'tr' ? ',' : '.');
  const [v, setV] = useState({ qty: show(item?.qty), labour_hours: show(item?.labour_hours), material: show(item?.material), machine: show(item?.machine), subcontract: show(item?.subcontract), source: item?.source ?? '', source_note: item?.source_note ?? '' });
  const [q, setQ] = useState(words), n = (s: string) => { const x = parseNumber(s, lang); return x === null || Number.isNaN(x) ? null : x; };
  const unit = unitCost({ labour_hours: n(v.labour_hours), material: n(v.material), machine: n(v.machine), subcontract: n(v.subcontract) }, rates), sell = unit * factorOf(rates), qty = n(v.qty) ?? 0;
  const go = (o: Record<string, string>) => { const u = new URLSearchParams({ line: item?.id ?? 'new', ...(work ? { w: work } : {}), ...(q ? { s: q } : {}), ...o }); router.replace(`${at}?${u}`, { scroll: false }); };
  const field = (k: keyof typeof v, label: string, hint?: string) => <Field label={label} hint={hint}><input name={k} inputMode="decimal" className="input" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>;
  // A figure for another unit says nothing about this line: it is shown, but cannot be taken over.
  const fits = own.filter((o) => sameUnit(o.unit, item?.unit)), typical = median(fits.map((o) => o.per)), prices = paid.filter((p) => p.here !== null && sameUnit(p.unit, item?.unit)).map((p) => p.here!), mid = median(prices);
  const other = <span className="text-[11px] text-muted">{tx('another unit')}</span>;
  const use = (o: Partial<typeof v>) => setV({ ...v, ...o });
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <form action={saveItem} className="grid grid-cols-2 gap-3">
        <input type="hidden" name="id" value={tender} />{item && <input type="hidden" name="item_id" value={item.id} />}
        <div className="col-span-2"><Field label={tx('Description')} required><textarea name="description" required rows={2} maxLength={500} defaultValue={item?.description} className="input" /></Field></div>
        <Field label={tx('No.')}><input name="code" maxLength={40} defaultValue={item?.code ?? ''} className="input" /></Field>
        <Field label={tx('Section')}><input name="section" maxLength={120} defaultValue={item?.section ?? ''} className="input" /></Field>
        {field('qty', tx('Quantity'))}
        <Field label={tx('Unit')}><input name="unit" maxLength={20} defaultValue={item?.unit ?? ''} className="input" /></Field>
        <div className="col-span-2"><Field label={tx('Our work item')} hint={tx('Links the line to our own production and later to the budget')}><select name="work_code" value={work} onChange={(e) => go({ w: e.target.value })} className="input"><option value="">—</option>{work && !works.some((w) => w.code === work) && <option value={work}>{work}</option>}{works.map((w) => <option key={w.code} value={w.code}>{w.code} · {w.name}</option>)}</select></Field></div>
        <p className="col-span-2 mt-1 border-t border-border pt-3 text-[13px] font-semibold">{tx('Cost of one unit')}</p>
        {field('labour_hours', tx('Man-hours'), rates.labour_rate ? `× ${fmtMoney(rates.labour_rate)} ${currency}` : tx('Enter the cost of one man-hour on the page'))}
        {field('material', `${tx('Material')} (${currency})`)}
        {field('machine', `${tx('Machine')} (${currency})`)}
        {field('subcontract', `${tx('Subcontractor')} (${currency})`)}
        <Field label={tx('Where the price comes from')}><select name="source" value={v.source} onChange={(e) => use({ source: e.target.value })} className="input"><option value="">—</option>{Object.entries(SOURCE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={tx('Note on the source')}><input name="source_note" maxLength={300} value={v.source_note} onChange={(e) => use({ source_note: e.target.value })} className="input" /></Field>
        <dl className="col-span-2 grid grid-cols-3 gap-2 rounded-lg border border-border bg-surface-2/50 p-3 text-[12px]">
          {[[tx('Our unit cost'), fmtMoney(unit)], [tx('Offered unit price'), fmtMoney(sell)], [tx('Offered amount'), fmtNum(sell * qty, 0)]].map(([l, x]) => <div key={l}><dt className="text-muted">{l}</dt><dd className="text-[16px] font-semibold tabular-nums">{x}</dd></div>)}</dl>
        <button className="btn-gold">{tx('Save')}</button>
        {next && <button name="next" value={next} className="btn-ghost">{tx('Save, next line without a price')}</button>}
      </form>
      <div className="space-y-4">
        {earlier.length > 0 && <section className="rounded-xl border border-gold/40 bg-gold/5 p-3">
          <h3 className="text-[13px] font-semibold">{tx('How our last bid held')}</h3>
          <ul className="divide-y divide-border/60 text-[13px]">{earlier.slice(0, 4).map((e) => <li key={`${e.title}${e.what}`} className="flex items-start justify-between gap-3 py-1.5"><span className="min-w-0"><span className="block">{e.what}</span><span className="block text-[11px] text-muted">{e.title}</span></span><span className="shrink-0 text-end"><b className={`block tabular-nums ${e.pct > 3 ? 'text-danger' : e.pct < -3 ? 'text-ok' : ''}`}>{e.pct > 0 ? '+' : ''}{pctText(fmtNum(e.pct, 1))}</b><span className="block text-[11px] tabular-nums text-muted">{tx('bid {a}, real {b}', { a: fmtMoney(e.bid), b: fmtMoney(e.real) })}</span></span></li>)}</ul>
        </section>}
        <section className="rounded-xl border border-border p-3">
          <h3 className="text-[13px] font-semibold">{tx('How long it took us')}</h3>
          <p className="mb-2 text-[11px] text-muted">{tx('Man-hours of the crews divided by the quantity in the daily reports')}</p>
          {own.length ? <>
            <ul className="divide-y divide-border/60 text-[13px]">{[...fits, ...own.filter((o) => !fits.includes(o))].slice(0, 6).map((o, i) => <li key={i} className="flex items-center gap-2 py-1.5"><span className="min-w-0 flex-1"><span className="block truncate">{o.project}</span><span className="block text-[11px] text-muted">{fmtNum(o.qty, 0)} {o.unit} · {o.from} – {o.to}</span></span><b className="tabular-nums">{fmtNum(o.per, 2)}</b>{!fits.includes(o) ? other : <button type="button" className="text-[12px] text-gold hover:underline" onClick={() => use({ labour_hours: show(o.per), source: 'own_rate', source_note: `${o.project} · ${o.code}`.slice(0, 300) })}>{tx('Use')}</button>}</li>)}</ul>
            {fits.length > 1 && typical !== null && <button type="button" className="btn-ghost mt-2 w-full" onClick={() => use({ labour_hours: show(typical), source: 'own_rate', source_note: tx('Middle value of {n} projects', { n: fits.length }) })}>{tx('Use the middle value: {v} man-hours', { v: fmtNum(typical, 2) })}</button>}
          </> : <p className="text-[12px] text-muted">{work ? tx('No site has recorded a quantity for this work item yet.') : tx('Choose our work item on the left.')}</p>}
        </section>
        <section className="rounded-xl border border-border p-3">
          <h3 className="text-[13px] font-semibold">{tx('What we paid before')}</h3>
          <form className="mb-2 mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); go({ s: q }); }} data-nodraft><input value={q} onChange={(e) => setQ(e.target.value)} className="input" placeholder={tx('Words of the item')} aria-label={tx('Words of the item')} /><button className="btn-ghost">{tx('Search')}</button></form>
          {paid.length ? <>
            {mid !== null && prices.length > 1 && <button type="button" className="btn-ghost mb-2 w-full" onClick={() => use({ material: show(mid), source: 'purchase', source_note: tx('Middle value of {n} orders', { n: prices.length }) })}>{tx('Use the middle value: {v}', { v: `${fmtMoney(mid)} ${currency}` })}</button>}
            <ul className="max-h-[300px] divide-y divide-border/60 overflow-auto text-[13px]">{paid.map((p) => <li key={p.id} className="flex items-center gap-2 py-1.5"><span className="min-w-0 flex-1"><span className="block truncate" title={p.what}>{p.what}</span><span className="block truncate text-[11px] text-muted">{p.on} · <Link href={`/app/orders/${p.po_id}`} className="hover:text-gold">{p.po}</Link>{p.vendor ? ` · ${p.vendor}` : ''}</span></span>
              <span className="text-end"><b className="block tabular-nums">{p.here === null ? '—' : fmtMoney(p.here)}</b><span className="block text-[11px] text-muted">{p.currency !== currency ? `${fmtMoney(p.price)} ${p.currency}` : ''} / {p.unit}</span></span>
              {p.here !== null && (!sameUnit(p.unit, item?.unit) ? other : <button type="button" className="text-[12px] text-gold hover:underline" onClick={() => use({ material: show(p.here), source: 'purchase', source_note: `${p.po} · ${p.on}` })}>{tx('Use')}</button>)}</li>)}</ul>
          </> : <p className="text-[12px] text-muted">{q ? tx('No approved order has a line with these words.') : tx('Type one or two words of the item.')}</p>}
        </section>
      </div>
    </div>
  );
}
