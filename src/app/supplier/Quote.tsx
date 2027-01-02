'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ChevronDown, Loader2 } from 'lucide-react';
import DateField from '@/components/DateField';
import { dbMessage } from '@/lib/db-message';
import { fmtNum, fmtTime, decimalInput } from '@/lib/format';
import { notNumber, parseNumber } from '@/lib/number';
import { createClient } from '@/lib/supabase/client';
import { money, type OneRfq, type QuoteBody } from '@/lib/supplier';
import { tx } from '@/lib/tx';

type Row = { price: string; free: boolean; lead: string; note: string };
const CURRENCIES = ['TRY', 'EUR', 'USD', 'GBP'];

const rowsOf = (r: OneRfq, b: QuoteBody | null, again: boolean): Record<string, Row> => Object.fromEntries(r.lines.map((l) => {
  const q = b?.lines.find((x) => x.id === l.id), price = q?.price ?? (again && !b ? l.last : undefined);
  return [l.id, { price: decimalInput(price), free: !!q?.free, lead: q?.lead_days == null ? '' : String(q.lead_days), note: q?.note ?? '' }];
}));

/** The prices of the firm. Everything typed is kept by itself; nobody sees it before "Send". Until the closing time a sent quote can be replaced. */
export default function Quote({ rfq: r }: { rfq: OneRfq }) {
  const begin = r.draft ?? r.sent, again = r.round > 1, router = useRouter();
  const [rows, setRows] = useState(() => rowsOf(r, begin, again)), [head, setHead] = useState(() => ({ currency: begin?.currency ?? r.terms.currency ?? 'TRY', lead: begin?.lead_days == null ? '' : String(begin.lead_days), payment: begin?.payment_terms ?? r.terms.payment ?? '', valid: begin?.validity_date ?? '', delivery: begin?.delivery_terms ?? r.terms.incoterm ?? '' }));
  const [open, setOpen] = useState<string | null>(null), [saved, setSaved] = useState<'' | 'typing' | 'saving' | string>(''), [bad, setBad] = useState(''), [sure, setSure] = useState(false), [busy, setBusy] = useState(false);
  const typed = useRef(false), turn = useRef(0);

  const read = useMemo(() => r.lines.map((l) => { const x = rows[l.id], p = parseNumber(x.price), d = parseNumber(x.lead); return { l, x, price: p, wrong: Number.isNaN(p) || (p !== null && p < 0) ? notNumber(x.price) : '', lead: d, leadWrong: d !== null && !(Number.isInteger(d) && d >= 0 && d <= 3650) }; }), [r.lines, rows]);
  const priced = read.filter((x) => x.price !== null && !x.wrong && (x.price > 0 || x.x.free)), total = priced.reduce((s, x) => s + x.price! * x.l.qty, 0), wrong = read.some((x) => x.wrong || x.leadWrong), lead = parseNumber(head.lead), leadWrong = lead !== null && !(Number.isInteger(lead) && lead >= 0 && lead <= 3650);
  const body = useCallback((): QuoteBody => ({
    currency: head.currency, lead_days: lead ?? undefined, payment_terms: head.payment || undefined, delivery_terms: head.delivery || undefined, validity_date: head.valid || undefined,
    lines: read.filter((x) => x.price !== null || x.lead !== null || x.x.note).map((x) => ({ id: x.l.id, price: x.price ?? undefined, free: x.x.free || undefined, lead_days: x.lead ?? undefined, note: x.x.note || undefined })),
  }), [head, lead, read]);

  // Kept one second after the last key. An answer that comes late does not hide a newer state.
  useEffect(() => {
    if (!typed.current || wrong || leadWrong) return;
    setSaved('typing');
    const n = ++turn.current, t = setTimeout(async () => {
      setSaved('saving');
      const { error } = await createClient().rpc('sp_quote', { p_rfq: r.id, p: body(), p_send: false });
      if (n !== turn.current) return;
      if (error) { setSaved(''); setBad(dbMessage(error.message)); } else { setBad(''); setSaved(new Date().toISOString()); }
    }, 1000);
    return () => clearTimeout(t);
  }, [body, r.id, wrong, leadWrong]);

  const change = (id: string, x: Partial<Row>) => { typed.current = true; setSure(false); setRows((a) => ({ ...a, [id]: { ...a[id], ...x } })); };
  const top = (x: Partial<typeof head>) => { typed.current = true; setSure(false); setHead((a) => ({ ...a, ...x })); };
  /** A column copied from a spreadsheet fills the items from this one on. */
  function paste(e: React.ClipboardEvent, at: number) {
    const cells = e.clipboardData.getData('text').replace(/\r/g, '').replace(/\n$/, '').split('\n').map((s) => s.split('\t')[0].trim());
    if (cells.length < 2) return;
    e.preventDefault(); typed.current = true; setSure(false);
    setRows((a) => { const b = { ...a }; cells.slice(0, r.lines.length - at).forEach((c, i) => { const id = r.lines[at + i].id; b[id] = { ...b[id], price: c }; }); return b; });
  }
  async function send(e?: React.FormEvent) {
    e?.preventDefault(); setBad('');
    if (wrong || leadWrong) return setBad(tx('Some figures cannot be read. They are marked in red.'));
    if (!priced.length) return setBad(tx('Enter at least one item price.'));
    if (!sure) return setSure(true);
    setBusy(true); turn.current++;
    const { error } = await createClient().rpc('sp_quote', { p_rfq: r.id, p: body(), p_send: true });
    setBusy(false); setSure(false);
    if (error) return setBad(dbMessage(error.message));
    typed.current = false; setSaved('sent'); router.refresh();
  }
  const state = wrong || leadWrong ? <span className="text-danger">{tx('Some figures cannot be read')}</span> : saved === 'typing' || saved === 'saving' ? <><Loader2 size={13} aria-hidden className="animate-spin" />{tx('Keeping…')}</> : saved === 'sent' ? <><Check size={13} aria-hidden />{tx('Sent')}</> : saved ? <><Check size={13} aria-hidden />{tx('Kept at {time}, not sent yet', { time: fmtTime(saved) })}</> : r.sent && r.draft ? tx('Your changes are kept but not sent yet') : r.sent ? tx('You can change your quote until the closing time') : tx('Kept as you type. You can change it until the closing time.');
  const unit = (q: number, u: string) => `${fmtNum(q)} ${u ?? ''}`;
  return (
    <form onSubmit={send} data-nodraft className="card overflow-hidden" aria-label={tx('Your prices')}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 pb-3 pt-3.5"><h2 className="text-[15px]">{again ? tx('Your new prices') : tx('Your prices')}</h2><span aria-live="polite" className="flex items-center gap-1.5 text-[12px] text-muted" suppressHydrationWarning>{state}</span></div>
      <ul className="divide-y divide-border/70 border-t border-border/70">
        {read.map(({ l, x, price, wrong: w, leadWrong: lw }, i) => { const more = open === l.id, sub = [l.code, l.brand, l.model, l.maker, l.size, l.drawing && tx('Drawing {no}', { no: l.drawing })].filter(Boolean).join(' · '); return (
          <li key={l.id} className="px-4 py-2.5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_110px_150px_130px_32px]">
              <div className="col-span-2 min-w-0 sm:col-span-1"><span className="break-words">{l.item}</span>{sub && <span className="block text-[12px] text-muted">{sub}</span>}{again && l.last != null && <span className="block text-[12px] text-muted">{tx('Your last price: {p}', { p: money(l.last, head.currency) })}</span>}</div>
              <span className="whitespace-nowrap tabular-nums text-muted sm:text-end">{unit(l.qty, l.unit)}</span>
              <input className={`input h-11 w-[150px] text-end tabular-nums ${w ? 'border-danger' : ''}`} inputMode="decimal" autoComplete="off" value={x.price} onChange={(e) => change(l.id, { price: e.target.value })} onPaste={(e) => paste(e, i)} aria-invalid={!!w} aria-label={tx('Unit price of {item}', { item: l.item })} placeholder={tx('Unit price')} />
              <span className="whitespace-nowrap tabular-nums sm:text-end">{price !== null && !w ? money(price * l.qty, head.currency) : <span className="text-muted">—</span>}</span>
              <button type="button" onClick={() => setOpen(more ? null : l.id)} aria-expanded={more} aria-label={tx('Delivery time and note of {item}', { item: l.item })} className="grid h-9 w-9 place-items-center justify-self-end rounded-lg text-muted hover:bg-surface-2"><ChevronDown size={16} aria-hidden className={more ? 'rotate-180' : ''} /></button>
            </div>
            {w && <p className="mt-1 text-[12px] text-danger">{w}</p>}
            {(more || x.note || x.lead || x.free || lw) && (
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[150px_minmax(0,1fr)_auto] sm:items-end">
                <label className="block"><span className="label">{tx('Delivery, days')}</span><input className={`input ${lw ? 'border-danger' : ''}`} inputMode="numeric" value={x.lead} onChange={(e) => change(l.id, { lead: e.target.value })} /></label>
                <label className="block"><span className="label">{tx('Note to this item')}</span><input className="input" maxLength={500} value={x.note} onChange={(e) => change(l.id, { note: e.target.value })} placeholder={tx('Another brand, minimum order…')} /></label>
                <label className="flex items-center gap-2 pb-2.5"><input type="checkbox" checked={x.free} onChange={(e) => change(l.id, { free: e.target.checked, price: e.target.checked ? '0' : x.price === '0' ? '' : x.price })} />{tx('Free of charge')}</label>
              </div>)}
          </li>); })}
      </ul>
      <div className="grid grid-cols-2 gap-3 border-t border-border/70 px-4 py-4 lg:grid-cols-4">
        <label className="block"><span className="label">{tx('Currency')}</span><select className="input" value={head.currency} onChange={(e) => top({ currency: e.target.value })}>{[...new Set([head.currency, ...(r.terms.currency ? [r.terms.currency] : []), ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="block"><span className="label">{tx('Delivery, days')}</span><input className={`input ${leadWrong ? 'border-danger' : ''}`} inputMode="numeric" value={head.lead} onChange={(e) => top({ lead: e.target.value })} /></label>
        <label className="block"><span className="label">{tx('Price valid until')}</span><DateField value={head.valid} onChange={(e) => top({ valid: e.target.value })} /></label>
        <label className="block"><span className="label">{tx('Payment terms')}</span><input className="input" maxLength={500} value={head.payment} onChange={(e) => top({ payment: e.target.value })} /></label>
        <label className="col-span-2 block lg:col-span-4"><span className="label">{tx('Delivery terms')}</span><input className="input" maxLength={500} value={head.delivery} onChange={(e) => top({ delivery: e.target.value })} /></label>
      </div>
      {bad && <p role="alert" className="border-t border-border/70 bg-danger/10 px-4 py-2.5 text-danger">{bad}</p>}
      {sure && (
        <div role="alertdialog" aria-label={tx('Send the quote?')} className="border-t border-border/70 bg-warn/15 px-4 py-3">
          <p>{priced.length < r.lines.length ? tx('{n} of {m} items have no price. Your quote goes out without them.', { n: r.lines.length - priced.length, m: r.lines.length }) : tx('All {m} items are priced.', { m: r.lines.length })} {r.sealed ? tx('Nobody can open your quote before the closing time.') : tx('The buyer sees your quote at once.')}</p>
          <div className="mt-2.5 flex flex-wrap gap-2"><button className="btn-gold" disabled={busy}>{busy ? tx('Sending…') : tx('Yes, send {total}', { total: money(total, head.currency) })}</button><button type="button" className="btn-ghost" onClick={() => setSure(false)}>{tx('Not yet')}</button></div>
        </div>)}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-4 py-3">
        <span><span className="text-muted">{tx('{n} of {m} items priced', { n: priced.length, m: r.lines.length })}</span> <b className="ms-2 whitespace-nowrap text-[17px] font-semibold tabular-nums">{money(total, head.currency)}</b></span>
        {!sure && <button className="btn-gold min-h-[44px] max-sm:w-full" disabled={busy}>{r.sent ? tx('Send the new version') : tx('Send the quote')}</button>}
      </div>
    </form>
  );
}
