'use client';
import { useState } from 'react';
import { Check, PackagePlus, Trash2 } from 'lucide-react';
import type { Live } from '@/lib/auction';
import { fmtNum, pctText, decimalInput } from '@/lib/format';
import { parseMoney } from '@/lib/number';
import { lower, money } from '@/lib/supplier';
import { tx } from '@/lib/tx';

/** Package bids: several items together for less than their single prices. */
export default function AuctionPackages({ a, may, put }: { a: Live; may: boolean; put: (items: string[], amount: number | null, sure: boolean) => Promise<boolean> }) {
  const [picked, setPicked] = useState<string[]>([]), [text, setText] = useState(''), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false), own = a.packages ?? [], name = new Map(a.items.map((i) => [i.id, i.name])), sum = (ids: string[]) => ids.reduce((t, id) => t + (a.items.find((i) => i.id === id)?.last ?? 0), 0);
  const single = sum(picked), v = text.trim() ? parseMoney(text) ?? NaN : null, bad = v === null ? '' : Number.isNaN(v) || v <= 0 ? tx('This is not a price.') : v >= single ? tx('A package has to be cheaper than its single prices: at most {m}.', { m: money(single - 0.01, a.currency) }) : '', ok = picked.length > 1 && v !== null && !bad, drop = ok ? (1 - v! / single) * 100 : 0, warn = drop > a.rules.big_drop;
  const pick = (id: string, on: boolean) => { setAsk(false); setPicked((l) => (on ? [...l, id] : l.filter((x) => x !== id))); };
  async function send() { setBusy(true); const done = await put(picked, v, true); setBusy(false); setAsk(false); if (done) { setPicked([]); setText(''); } }
  if (!may && !own.length) return null;
  return (
    <section className="card overflow-hidden"><div className="px-5 pb-3 pt-4"><h2 className="text-[17px]">{tx('Prices for several items together')}</h2>{may && <p className="text-muted">{tx('Do some items cost you less together? Give one price for them. You get such a package as a whole or not at all, and your single prices stay valid beside it.')}</p>}</div>
      {own.length > 0 && <ul className="divide-y divide-border/60 border-t border-border/60">{own.map((p) => { const s = sum(p.items); return (
        <li key={p.items.join()} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5"><span className="min-w-0 flex-1 basis-56">{p.won && <Check size={15} aria-label={tx('Won')} className="me-1.5 inline text-ok" />}{p.items.map((id) => name.get(id)).join(' + ')}</span><span className="tabular-nums"><b className="font-semibold">{money(p.amount, a.currency)}</b>{s > p.amount && <span className="ms-2 text-[12px] text-muted">{tx('{p} lower', { p: lower(s, p.amount) })}</span>}</span>
          {may && <button type="button" className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-ink" aria-label={tx('Take this package out: {list}', { list: p.items.map((id) => name.get(id)).join(', ') })} disabled={busy} onClick={async () => { setBusy(true); await put(p.items, null, false); setBusy(false); }}><Trash2 size={16} aria-hidden /></button>}</li>); })}</ul>}
      {may && <form data-nodraft className="space-y-3 border-t border-border/60 px-5 py-4" onSubmit={(e) => { e.preventDefault(); if (!ok) return; if (ask) void send(); else setAsk(true); }}>
        <fieldset><legend className="mb-1.5 font-medium">{tx('Which items belong together?')}</legend><div className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">{a.items.map((i) => <label key={i.id} className={`flex min-h-[36px] items-center gap-2.5 ${i.last == null ? 'opacity-60' : ''}`}><input type="checkbox" disabled={i.last == null} checked={picked.includes(i.id)} onChange={(e) => pick(i.id, e.target.checked)} /><span className="min-w-0 flex-1 truncate">{i.name}</span><span className="tabular-nums text-muted">{money(i.last, a.currency)}</span></label>)}</div></fieldset>
        {picked.length > 1 && <><p>{tx('Your single prices for these come to {m}.', { m: money(single, a.currency) })}</p>
          <div className="flex flex-wrap items-center gap-2.5"><label htmlFor="pack" className="font-medium">{tx('Together')}</label><input id="pack" inputMode="decimal" autoComplete="off" value={text} onChange={(e) => { setText(e.target.value); setAsk(false); }} className={`input h-[46px] w-48 text-end text-[18px] font-semibold tabular-nums ${bad ? 'border-danger' : ''}`} />{[3, 5, 10].map((p) => <button key={p} type="button" className="btn-ghost min-h-[40px]" onClick={() => { setText(decimalInput(Math.floor(single * (100 - p)) / 100)); setAsk(false); }}>−{pctText(p)}</button>)}</div>
          <p aria-live="polite" className={bad ? 'text-danger' : warn ? 'font-medium text-warn' : 'text-muted'}>{bad || (ok ? tx('{p} below the single prices.', { p: pctText(fmtNum(Math.round(drop * 10) / 10, 1)) }) + (warn ? ` ${tx('Check the figure.')}` : '') : '')}</p></>}
        {ask && ok ? <div className="flex flex-wrap items-center gap-3 rounded-lg bg-gold/15 px-4 py-3"><span className="min-w-0 flex-1 basis-48"><b className="text-[19px] tabular-nums">{money(v, a.currency)}</b> {tx('for {n} items together. It is binding.', { n: picked.length })}</span><button className="btn-gold min-h-[46px] max-sm:w-full" disabled={busy}>{busy ? tx('Sending…') : tx('Confirm and send')}</button><button type="button" className="btn-ghost min-h-[46px] max-sm:w-full" onClick={() => setAsk(false)}>{tx('Cancel')}</button></div>
          : <button className="btn-ghost min-h-[46px] max-sm:w-full" disabled={!ok || a.phase !== 'live'}><PackagePlus size={16} aria-hidden />{picked.length < 2 ? tx('Choose at least two items') : tx('Offer this package')}</button>}
      </form>}
    </section>);
}
