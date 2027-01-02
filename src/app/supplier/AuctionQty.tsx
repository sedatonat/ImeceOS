'use client';
import { useState } from 'react';
import { Check } from 'lucide-react';
import { Left, useLeft } from '@/components/TimeLeft';
import type { Item, Live } from '@/lib/auction';
import { fmtNum, decimalInput } from '@/lib/format';
import { parseNumber } from '@/lib/number';
import { money, unitMoney, type Line } from '@/lib/supplier';
import { tx } from '@/lib/tx';

type Put = (item: string, qty: number, saw: number) => Promise<boolean>;
const Fact = ({ label, children }: { label: string; children: string }) => <div className="min-w-0"><dt className="text-[12px] text-muted">{label}</dt><dd className="truncate font-semibold tabular-nums">{children}</dd></div>;

/** Yankee and Brazilian: the unit price comes from the clock, the firm answers with a quantity. One card for each item. */
export default function QtyItems({ a, at, lines, may, put, leave }: { a: Live; at: number; lines: Map<string, Line>; may: boolean; put: Put; leave?: (id: string) => Promise<void> }) {
  return <ul className={`grid grid-cols-1 gap-4 ${a.items.length > 1 ? 'lg:grid-cols-2' : ''}`}>{a.items.map((i) => <One key={i.id} a={a} i={i} at={at} line={lines.get(i.lines[0])} may={may} put={put} leave={leave && (() => leave(i.id))} />)}</ul>;
}

function One({ a, i, at, line, may, put, leave }: { a: Live; i: Item; at: number; line?: Line; may: boolean; put: Put; leave?: () => Promise<void> }) {
  const yankee = a.engine === 'yankee', unit = i.unit ?? line?.unit ?? '', q = (v?: number) => `${fmtNum(v ?? 0, 4)} ${unit}`.trim();
  const [text, setText] = useState(''), [ask, setAsk] = useState<{ qty: number; price: number; step: number } | null>(null), [busy, setBusy] = useState(false), [out, setOut] = useState(false), left = useLeft(i.next_in, at, a.phase === 'live');
  const most = yankee ? i.left ?? 0 : i.cap ?? 0, v = text.trim() ? parseNumber(text) ?? NaN : null, bad = v === null ? '' : Number.isNaN(v) || v <= 0 ? tx('This is not a quantity.') : v > most + 1e-9 ? (yankee ? tx('There are only {n} left.', { n: q(most) }) : i.step! > 1 ? tx('You can write at most {n}, as in the round before.', { n: q(most) }) : tx('No more than {n} is needed.', { n: q(most) })) : '', ok = v !== null && !bad;
  // The price may change while the question stands on the screen: then it is asked again with the new one.
  const fresh = ask && ask.step === i.step ? ask : null, next = i.price != null && i.by ? i.price + (yankee ? i.by : -i.by) : null, others = line?.last != null ? tx('Your price in the RFQ: {m}', { m: unitMoney(line.last, a.currency) }) : '';
  async function send(qty: number, saw: number) { setBusy(true); const done = await put(i.id, qty, saw); setBusy(false); setAsk(null); if (done) setText(''); }
  return (
    <li className="card overflow-hidden">
      <div className="ink bg-side px-5 py-4 text-ink"><div className="flex items-baseline justify-between gap-3"><h3 className="min-w-0 text-[15px]">{i.name}</h3>{!i.over && <Left left={i.next_in} at={at} run={a.phase === 'live'} className="text-[19px]" />}</div>
        {(!i.over || yankee || i.share) && <p className="mt-1 flex flex-wrap items-baseline gap-x-3"><b className="text-[32px] font-semibold leading-tight tabular-nums tracking-[-0.035em] md:text-[38px]">{unitMoney(i.share?.unit_price ?? i.price, a.currency)}</b><span className="text-muted">{tx('for one {unit}', { unit: unit || tx('piece') })}</span></p>}
        <p className="text-muted">{[i.over ? tx('This item is over.') : yankee ? (i.last_step ? tx('This is the last price.') : next != null ? tx('Then {m}', { m: unitMoney(next, a.currency) }) : '') : [tx('Round {n}', { n: i.step }), next != null && next > 0 ? tx('then {m}', { m: unitMoney(next, a.currency) }) : ''].filter(Boolean).join(', '), i.over ? '' : others].filter(Boolean).join(' · ')}</p></div>
      <div className="space-y-3 px-5 py-4">
        <dl className="grid grid-cols-3 gap-3"><Fact label={tx('Needed')}>{q(i.need)}</Fact>{yankee ? <Fact label={tx('Still free')}>{q(i.left)}</Fact> : i.inside != null && <Fact label={tx('Firms in')}>{String(i.inside)}</Fact>}<Fact label={yankee ? tx('You have taken') : tx('You offer now')}>{i.mine ? q(i.mine) : '—'}</Fact></dl>
        {i.share ? <p className="font-medium text-ok"><Check size={16} aria-hidden className="me-1.5 inline" />{tx('{n} is yours at {m} each, {t} in total.', { n: q(i.share.qty), m: unitMoney(i.share.unit_price, a.currency), t: money(i.share.qty * i.share.unit_price, a.currency) })}</p>
          : i.over ? <p className={i.mine ? 'font-medium text-ok' : 'text-muted'}>{yankee ? (i.mine ? tx('{n} is yours.', { n: q(i.mine) }) : tx('The quantity is placed, or the price reached its end.')) : a.phase === 'ended' ? tx('You have no part in this item.') : tx('The result is being worked out.')}</p>
          : !may ? null : !yankee && (!i.still_in || out) ? <p className="text-muted">{tx('You are out. You can follow the rest here.')}</p>
          : fresh ? (
            <div className="flex flex-wrap items-center gap-3 rounded-lg bg-gold/15 px-4 py-3"><span className="min-w-0 flex-1 basis-48">{yankee ? tx('You take') : tx('You offer')} <b className="tabular-nums">{q(fresh.qty)}</b> × {unitMoney(fresh.price, a.currency)} = <b className="whitespace-nowrap text-[17px] tabular-nums">{money(fresh.qty * fresh.price, a.currency)}</b><span className="block text-muted">{yankee ? tx('It is binding and cannot be taken back.') : tx('It is binding. You can correct it until the round ends.')}</span></span><button type="button" className="btn-gold min-h-[46px] max-sm:w-full" disabled={busy || a.phase !== 'live'} onClick={() => void send(fresh.qty, yankee ? fresh.price : fresh.step)}>{busy ? tx('Sending…') : tx('Confirm and send')}</button><button type="button" className="btn-ghost min-h-[46px] max-sm:w-full" onClick={() => setAsk(null)}>{tx('Cancel')}</button></div>
          ) : (
            <form data-nodraft className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (ok) setAsk({ qty: v!, price: i.price!, step: i.step! }); }}>
              {!yankee && i.confirmed && <p className="text-ok"><Check size={16} aria-hidden className="me-1.5 inline" />{tx('You are in this round with {n}. Until it ends you can correct the quantity.', { n: q(i.mine) })}{left !== null && ` ${tx('New price in {n} s', { n: Math.ceil(left) })}`}</p>}
              <label htmlFor={`q${i.id}`} className="block font-medium">{yankee ? tx('How much do you take at this price?') : tx('How much can you supply at this price?')}</label>
              <div className="flex flex-wrap items-center gap-2.5"><span className="flex flex-1 basis-40 items-center gap-2"><input id={`q${i.id}`} inputMode="decimal" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} className={`input h-[48px] min-w-0 text-end text-[20px] font-semibold tabular-nums ${bad ? 'border-danger' : ''}`} /><span className="shrink-0 text-muted">{unit}</span></span>
                <button type="button" className="btn-ghost min-h-[48px]" onClick={() => setText(decimalInput(most))}>{tx('All of it')}</button><button className="btn-gold min-h-[48px] max-sm:w-full sm:px-6" disabled={!ok || a.phase !== 'live'}>{yankee ? tx('We take it') : tx('I am in')}</button></div>
              <p aria-live="polite" className={bad ? 'text-danger' : 'text-muted'}>{bad || (ok ? tx('{m} in total', { m: money(v! * i.price!, a.currency) }) : yankee ? tx('If you wait, the price rises, but others may take the rest before you.') : i.confirmed ? '' : tx('If you do not answer before the time is up, you are out.'))}</p>
              {!yankee && leave && !i.confirmed && <button type="button" className="text-[12px] text-muted underline" onClick={() => { setOut(true); void leave(); }}>{tx('We stop here')}</button>}
            </form>)}
      </div>
    </li>);
}
