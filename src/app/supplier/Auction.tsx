'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Flag, Megaphone, Pause, Trophy, Wifi, WifiOff } from 'lucide-react';
import { Pill } from '@/components/ui';
import RaceChart from '@/components/RaceChart';
import { Left, Track, useLeft } from '@/components/TimeLeft';
import { byClock, byQty, byRate, checkBid, kindOf, outText, rateOf, ready, reasonText, refusal, ruleTexts, span, standing, termKeys, TERMS, termsFactor, termsText, type BidAnswer, type Item, type Live, type TermKey, type Terms } from '@/lib/auction';
import { dbMessage } from '@/lib/db-message';
import { fmtDateTimeS, fmtNum, fmtTime, pctText, amountInput, decimalInput } from '@/lib/format';
import { parseMoney, parseNumber } from '@/lib/number';
import { createClient } from '@/lib/supabase/client';
import { lower, money, unitMoney, type Line } from '@/lib/supplier';
import { tx } from '@/lib/tx';
import AuctionPackages from './AuctionPackages';
import QtyItems from './AuctionQty';

type More = { /** several criteria */ terms?: Terms; /** Yankee, Brazilian */ qty?: number };
/** Where the page gets the auction from and sends its bids to: the database, or the practice run in the browser. */
export type Source = {
  read: () => Promise<Live | null>; bid: (item: string, amount: number | null, units: Record<string, number> | null, sure: boolean, saw: number | null, more?: More) => Promise<BidAnswer | string>;
  /** package bids; without an amount the package is taken out */ pack?: (items: string[], amount: number | null, sure: boolean) => Promise<BidAnswer | string>;
  accept?: (yes: boolean) => Promise<string | void>; auto?: (item: string, lowest: number | null) => Promise<BidAnswer | string>; leave?: (item: string) => Promise<string | void>; back?: (no: number, reason: string) => Promise<string | void>;
};
const rpc = async (f: string, p: Record<string, unknown>) => { const { data, error } = await createClient().rpc(f, p); return error ? { bad: dbMessage(error.message) } : { data }; };
export const database = (rfq: string, auction: string, as?: string): Source => ({
  async read() {
    const ask = async () => (await rpc('sp_auction', { p_rfq: rfq, p_as: as ?? null })).data as Live | undefined;
    const a = await ask();
    if (!a?.due || a.looking) return a ?? null;
    await rpc('rfq_auction_tick', { p_id: a.id });   // the time is up: whoever is here first asks for the result
    return (await ask()) ?? null;
  },
  async bid(item, amount, units, sure, saw, more) { const r = await rpc('sp_bid', { p_item: item, p_amount: amount, p_units: units, p_sure: sure, p_saw: saw, p_terms: more?.terms ?? null, p_qty: more?.qty ?? null }); return r.bad ?? (r.data as BidAnswer); },
  async pack(items, amount, sure) { const r = await rpc('sp_package', { p_auction: auction, p_items: items, p_amount: amount, p_sure: sure }); return r.bad ?? (r.data as BidAnswer); },
  accept: async (yes) => (await rpc('sp_auction_accept', { p_auction: auction, p_yes: yes })).bad,
  async auto(item, lowest) { const r = await rpc('sp_auto', { p_item: item, p_lowest: lowest }); return r.bad ?? (r.data as BidAnswer); },
  leave: async (item) => (await rpc('sp_leave', { p_item: item })).bad,
  back: async (no, reason) => (await rpc('sp_take_back', { p_auction: auction, p_no: no, p_reason: reason })).bad,
});

type At = { a: Live; at: number };
const TONE = { ok: 'text-[#8fdbab]', warn: 'text-[#ffd27a]', danger: 'text-[#ffb39a]' };
// Three cells beside each other; on the phone the third goes below, in one line.
const CELLS = 'md:[&:not(:first-child)]:border-s [&:nth-child(2)]:border-s max-md:[&:nth-child(3)]:col-span-2 max-md:[&:nth-child(3)]:grid max-md:[&:nth-child(3)]:grid-cols-[minmax(0,1fr)_auto] max-md:[&:nth-child(3)]:items-baseline max-md:[&:nth-child(3)]:border-t max-md:[&:nth-child(3)]:pt-3';
const Cell = ({ label, children, text, tone }: { label: ReactNode; children: ReactNode; text?: ReactNode; tone?: 'ok' | 'warn' | 'danger' }) => <div className={`flex min-w-0 flex-col gap-0.5 border-white/20 px-4 sm:px-6 ${CELLS}`}><span className="text-muted">{label}</span>{children}<span className={`mt-auto ${tone ? TONE[tone] : 'text-muted'}`}>{text}</span></div>;

export default function Auction({ first, source, lines, end, talk, practice, trial }: { first: Live; source: Source; lines: Line[]; end?: () => void; talk?: ReactNode; practice?: ReactNode; trial?: boolean }) {
  const [{ a, at }, set] = useState<At>({ a: first, at: 0 }), [lost, setLost] = useState(false), [say, setSay] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null), router = useRouter(), stood = (x: Live) => (x.given_up ? 'given_up' : x.phase), phase = useRef(stood(first)), src = useRef(source); src.current = source;
  const pull = useCallback(async () => {
    const t = performance.now(), d = await src.current.read().catch(() => null);
    if (!d) { setLost(true); return null; }
    setLost(false); set({ a: d, at: (t + performance.now()) / 2 });
    if (phase.current !== stood(d)) { if (['ended', 'cancelled'].includes(d.phase)) { if (end) end(); else router.refresh(); } phase.current = stood(d); }
    return d;
  }, [router, end]);
  useEffect(() => {
    let stop = false, t: ReturnType<typeof setTimeout>;
    const wait = (x: Live | null) => !x ? 2500 : document.visibilityState !== 'visible' ? 8000 : x.phase === 'soon' ? (Date.parse(x.starts_at) - Date.parse(x.now) < 90_000 ? 1500 : 10_000) : x.phase === 'live' || x.phase === 'closing' ? (byClock(x.engine) || x.engine === 'turns' || (x.left ?? 0) < 130 ? 1000 : 1800) : x.phase === 'paused' || x.phase === 'between' ? 3000 : 20_000;
    const loop = async () => { clearTimeout(t); const x = await pull(); if (!stop) t = setTimeout(loop, wait(x)); }, seen = () => { if (document.visibilityState === 'visible') void loop(); };
    void loop(); document.addEventListener('visibilitychange', seen);
    return () => { stop = true; clearTimeout(t); document.removeEventListener('visibilitychange', seen); };
  }, [pull]);

  const byId = useMemo(() => new Map(lines.map((l) => [l.id, l])), [lines]), run = a.phase === 'live', live = run || a.phase === 'paused', one = a.items.length === 1, clocked = byClock(a.engine), shared = byQty(a.engine), i0 = a.items[0], turn = a.engine === 'turns' ? a.turn : undefined, myTurn = a.engine !== 'turns' || !!turn?.mine;
  async function put(item: string, amount: number | null, units: Record<string, number> | null, sure: boolean, saw: number | null = null, more?: More): Promise<boolean> {
    setSay(null);
    const r = await src.current.bid(item, amount, units, sure, saw, more), ok = typeof r !== 'string' && r.state === 'ok';
    setSay(ok ? { tone: 'ok', text: a.engine === 'yankee' ? tx('It is yours. Quantity and price are binding.') : a.engine === 'brazil' ? tx('You are in this round.') : a.engine === 'dutch' ? tx('It is yours. The price is binding.') : a.engine === 'japanese' ? tx('You are in at this price.') : tx('Your price is in.') } : { tone: 'danger', text: typeof r === 'string' ? r : r.state === 'ask' ? tx('That is {p} below your last price. Check the figure.', { p: pctText(fmtNum(r.pct)) }) : refusal(r, a.currency, a.items.find((x) => x.id === item)?.unit) });
    await pull();
    return ok;
  }
  async function pack(items: string[], amount: number | null, sure: boolean): Promise<boolean> {
    setSay(null);
    const r = await src.current.pack!(items, amount, sure), ok = typeof r !== 'string' && r.state === 'ok';
    setSay(ok ? { tone: 'ok', text: amount === null ? tx('The package is out.') : tx('Your package is in.') } : { tone: 'danger', text: typeof r === 'string' ? r : refusal(r, a.currency) });
    await pull();
    return ok;
  }
  const kind = kindOf(a.kind), s = one ? standing(a, i0) : null, mayBid = run && a.state === 'in' && !!a.accepted_at && !a.looking, total = a.items.reduce((t, i) => t + (i.last ?? 0), 0), ahead = a.items.filter((i) => i.lead).length;
  const message = say && <p role="status" className={`rounded-lg px-4 py-2.5 ${say.tone === 'ok' ? 'bg-ok/15' : 'bg-danger/15'}`}>{say.tone === 'ok' && <Check size={15} aria-hidden className="me-1.5 inline" />}{say.text}</p>;
  return (
    <div className={`mx-auto space-y-5 ${one ? 'max-w-[1060px]' : ''}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><p className="min-w-0 flex-1 basis-60 text-muted max-sm:basis-full">{[a.number, kind.name, a.scope === 'total' ? tx('for the total') : byQty(a.engine) ? tx('{n} items, prices for one unit', { n: a.items.length }) : tx('{n} prices, each with its own winner', { n: a.items.length })].join(' · ')}</p>
        <span className="flex items-center gap-1.5 text-[12px] text-muted">{lost ? <><WifiOff size={14} aria-hidden className="text-danger" />{tx('Connection lost, trying again')}</> : a.phase === 'paused' ? <><Pause size={14} aria-hidden />{tx('Auction paused')}</> : live ? <><Wifi size={14} aria-hidden className="text-ok" />{tx('Connected')}</> : null}</span>
        <details className="relative max-sm:ms-auto"><summary className="btn-ghost cursor-pointer list-none [&::-webkit-details-marker]:hidden">{tx('Rules')}</summary><div className="card absolute right-0 top-11 z-30 w-[min(340px,86vw)] p-4 shadow-2xl"><Rules a={a} /></div></details></div>

      {a.phase === 'soon' && <Before a={a} at={at} accept={source.accept && (async (yes) => { const bad = await source.accept!(yes); setSay(bad ? { tone: 'danger', text: bad } : null); await pull(); if (!bad && !end) router.refresh(); })} practice={practice} />}
      {!a.accepted_at && a.phase !== 'soon' && live && a.state === 'in' && !a.looking && source.accept && <section className="card p-5"><h2 className="text-[17px]">{tx('The auction is running. Accept its rules to take part.')}</h2><div className="mt-3"><Rules a={a} /></div><button className="btn-gold mt-4 min-h-[46px] max-sm:w-full" onClick={async () => { const bad = await source.accept!(true); setSay(bad ? { tone: 'danger', text: bad } : null); await pull(); }}>{tx('I accept, take part')}</button></section>}
      {['ended', 'cancelled', 'closing', 'between'].includes(a.phase) && <After a={a} trial={trial} />}

      {live && !shared && !(clocked && !one) && (
        <section className={`card ink grid grid-cols-2 gap-y-4 py-5 md:grid-cols-[1.15fr_1.25fr_1fr]`}>
          {one && !clocked ? <Cell label={s!.label} text={s!.text} tone={s!.tone}><b className={`font-semibold leading-none tracking-[-0.045em] ${s!.num ? 'text-[46px] md:text-[76px]' : 'my-2 text-[22px] md:text-[33px]'}`}>{s!.big}</b></Cell>
            : clocked ? <Cell label={tx('The price now')} text={a.engine === 'dutch' ? tx('The first firm that accepts gets the order.') : i0.inside ? tx('{n} firms are in', { n: i0.inside }) : tx('Round {n}', { n: i0.step })}><b className="my-2 font-semibold leading-none tracking-[-0.035em] text-[26px] md:text-[40px]">{money(i0.price, a.currency)}</b></Cell>
            : <Cell label={tx('You are ahead')} text={tx('of {n} prices', { n: a.items.length })}><b className="font-semibold leading-none tracking-[-0.045em] text-[34px] md:text-[38px]">{a.items.some((i) => i.lead != null) ? ahead : '—'}</b></Cell>}
          {turn ? <Cell label={turn.mine ? tx('It is your turn') : turn.wait != null ? tx('Your turn comes in') : tx('The running turn ends in')} text={[tx('Round {n} of {m}', { n: turn.round, m: a.rules.rounds }), turn.mine ? tx('Give your price before the time is up.') : turn.wait != null ? tx('{n} firms before you', { n: (turn.my_pos ?? 0) - (turn.pos ?? 0) }) : turn.round < a.rules.rounds ? tx('You have had your turn in this round.') : tx('You have had your last turn.')].join(' · ')}>
            <Left left={turn.mine ? turn.next_in : turn.wait ?? turn.next_in} at={at} run={run} className={`font-semibold leading-none tracking-[-0.045em] ${one ? 'text-[46px] md:text-[60px]' : 'text-[34px] md:text-[38px]'}`} /><Track left={turn.mine ? turn.next_in : turn.wait ?? turn.next_in} of={turn.mine || turn.wait == null ? a.rules.interval_s : a.rules.interval_s * turn.n} at={at} run={run} /></Cell> :
          <Cell label={clocked ? (a.engine === 'dutch' ? tx('Until the next price') : tx('Time to answer')) : a.rules.rounds > 1 ? tx('Time left in round {n} of {m}', { n: a.rules.round, m: a.rules.rounds }) : tx('Time left')} text={clocked ? (i0.last_step ? tx('This is the last price.') : i0.price != null && i0.by ? tx('Then {m}', { m: money(a.engine === 'dutch' ? i0.price + i0.by : i0.price - i0.by, a.currency) }) : '') : a.engine === 'english' && a.rules.ext_max > 0 ? <Ends a={a} at={at} /> : a.rules.random_s && a.ends_at ? tx('After {t} it ends at a moment nobody knows.', { t: fmtTime(a.ends_at) }) : a.ends_at ? tx('Ends at {t}', { t: fmtTime(a.ends_at) }) : ''}>
            <Left left={clocked ? i0.next_in : a.left} at={at} run={run} zero={a.rules.random_s ? tx('Any second') : undefined} className={`font-semibold leading-none tracking-[-0.045em] ${one ? 'text-[46px] md:text-[60px]' : 'text-[34px] md:text-[38px]'}`} /><Track left={clocked ? i0.next_in : a.left} of={clocked ? a.rules.interval_s : a.rules.duration_s} at={at} run={run} /></Cell>}
          <Cell label={clocked ? tx('Your price in the RFQ') : one ? tx('Your last price') : tx('Your total')} text={!clocked && one && a.kind === 'rate' && i0.list && i0.last != null ? tx('{p} discount on the list', { p: pctText(fmtNum(rateOf(i0.last, i0.list)!, 2)) }) : one && a.kind === 'criteria' && i0.value != null ? tx('worth {m} with your terms', { m: money(i0.value, a.currency) }) : one && a.kind === 'sale' ? (i0.start && i0.last && i0.last > i0.start ? tx('{m} more than at first', { m: money(i0.last - i0.start, a.currency) }) : '') : !clocked && one && i0.start && i0.last && i0.last < i0.start ? tx('{p} lower in total', { p: lower(i0.start, i0.last) }) : ''}><b className={`whitespace-nowrap font-semibold tracking-[-0.035em] md:my-2 ${one ? 'text-[24px] md:text-[33px]' : 'text-[24px] md:text-[27px]'}`}>{money(one ? (clocked ? i0.start : i0.last ?? i0.start) : total || null, a.currency)}</b></Cell>
        </section>)}
      {a.said && live && <p className="rounded-lg bg-warn/20 px-4 py-2.5">{a.phase === 'paused' ? <Pause size={15} aria-hidden className="me-1.5 inline" /> : <Megaphone size={15} aria-hidden className="me-1.5 inline" />}{reasonText(a.said)}</p>}
      {message}
      {live && mayBid && !myTurn && <p className="card px-5 py-4 text-muted">{turn?.wait != null ? tx('Other firms are bidding now. You can give your price when your turn comes.') : tx('Other firms are bidding now. Your last price stays valid.')}</p>}
      {live && one && !clocked && mayBid && myTurn && <BidForm key={i0.id} a={a} i={i0} lines={byId} put={put} auto={source.auto && a.rules.proxies ? async (v) => { const r = await source.auto!(i0.id, v); setSay(typeof r === 'string' ? { tone: 'danger', text: r } : r.state === 'ok' ? null : { tone: 'danger', text: refusal(r, a.currency) }); await pull(); } : undefined} />}
      {shared && (live || a.phase === 'ended') && a.state === 'in' && <QtyItems a={a} at={at} lines={byId} may={mayBid} put={(item, qty, saw) => put(item, null, null, false, saw, { qty })} leave={source.leave && (async (id) => { await source.leave!(id); await pull(); })} />}
      {live && one && clocked && !shared && (mayBid || i0.over) && <section className="card p-5"><OneButton a={a} i={i0} at={at} put={put} leave={source.leave && (async () => { await source.leave!(i0.id); await pull(); })} big /></section>}
      {live && !one && !shared && (clocked ? <ClockedItems a={a} at={at} lines={byId} may={mayBid} put={put} leave={source.leave && (async (id) => { await source.leave!(id); await pull(); })} /> : <ManyItems a={a} lines={byId} may={mayBid && myTurn} put={put} />)}
      {a.kind === 'package' && a.state === 'in' && (live || a.phase === 'ended') && source.pack && <AuctionPackages a={a} may={mayBid} put={pack} />}
      {one && i0.all && i0.history && <Everybody a={a} i={i0} />}
      <div className={`grid grid-cols-1 items-start gap-5 ${talk ? 'lg:grid-cols-2' : ''}`}>{(a.phase !== 'soon' || a.items.some((i) => i.bids?.length)) && <History a={a} back={live && !a.looking && !clocked ? source.back && (async (b, r) => { const bad = await source.back!(b, r); setSay(bad ? { tone: 'danger', text: bad } : { tone: 'ok', text: tx('The auction manager decides about it.') }); await pull(); }) : undefined} />}{talk}</div>
    </div>
  );
}

const Rules = ({ a }: { a: Live }) => <><ul className="divide-y divide-border/60">{ruleTexts(a).map((r) => <li key={r} className="py-1.5">{r}</li>)}</ul>{a.rules.note && <p className="mt-2 whitespace-pre-wrap border-t border-border/60 pt-2">{a.rules.note}</p>}</>;
function Ends({ a, at }: { a: Live; at: number }) {
  const s = useLeft(a.left, at, a.phase === 'live'), rest = a.rules.ext_max - a.rules.ext_count;
  return <>{rest <= 0 ? tx('It cannot be extended any more.') : s !== null && s <= a.rules.ext_window_s ? tx('A bid now adds {t}', { t: span(a.rules.ext_s) }) : a.rules.ext_count ? tx('Extended {n} of {m} times', { n: a.rules.ext_count, m: a.rules.ext_max }) : a.ends_at ? tx('Ends at {t}', { t: fmtTime(a.ends_at) }) : ''}</>;
}

/** Before the start: when, the rules, and the one answer that is needed. */
function Before({ a, at, accept, practice }: { a: Live; at: number; accept?: (yes: boolean) => Promise<void>; practice?: ReactNode }) {
  const left = (Date.parse(a.starts_at) - Date.parse(a.now)) / 1000, [read, setRead] = useState(false), [busy, setBusy] = useState(false), go = async (yes: boolean) => { setBusy(true); await accept?.(yes); setBusy(false); };
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <section className="card ink p-6"><span className="text-muted">{tx('The auction starts in')}</span><Left left={left} at={at} run className="mt-1 block text-[44px] font-semibold leading-tight tracking-[-0.045em] md:text-[56px]" /><p>{fmtDateTimeS(a.starts_at)}</p>
        {a.items.length === 1 && a.items[0].last != null && <p className="mt-4 border-t border-white/20 pt-3 text-muted">{tx('You start with your price from the RFQ:')} <b className="whitespace-nowrap text-ink">{money(a.items[0].last, a.currency)}</b></p>}</section>
      <section className="card p-5"><h2 className="text-[17px]">{a.accepted_at ? tx('You take part') : tx('The rules of this auction')}</h2><div className="mt-2"><Rules a={a} /></div>
        {!a.looking && a.state === 'in' && (a.accepted_at ? <p className="mt-4 flex items-center gap-2 text-ok"><Check size={17} aria-hidden />{tx('You have accepted the rules. Come back a few minutes before the start.')}</p> : accept && (
          <div className="mt-4 space-y-3 border-t border-border/60 pt-4"><label className="flex items-start gap-2.5"><input type="checkbox" className="mt-1" checked={read} onChange={(e) => setRead(e.target.checked)} /><span>{tx('We have read the rules and accept them. Every price we send is binding.')}</span></label>
            <div className="flex flex-wrap gap-2.5"><button className="btn-gold min-h-[44px]" disabled={!read || busy} onClick={() => void go(true)}>{tx('We take part')}</button><button className="btn-ghost min-h-[44px]" disabled={busy} onClick={() => void go(false)}>{tx('We do not take part')}</button></div></div>))}
        {practice && <div className="mt-4 border-t border-border/60 pt-4">{practice}</div>}</section>
    </div>);
}

function After({ a, trial }: { a: Live; trial?: boolean }) {
  const won = a.items.filter((i) => i.won), one = a.items.length === 1, wonAll = won.reduce((s, i) => s + (i.share ? i.share.qty * i.share.unit_price : i.pay ?? i.last ?? i.price ?? 0), 0), shared = byQty(a.engine), second = a.kind === 'vickrey' && won.some((i) => i.pay != null && i.pay !== i.last), Icon = won.length ? Trophy : Flag, place = one ? a.items[0].place : undefined, now = one && a.level > 0 && a.phase === 'between' ? standing(a, a.items[0]) : null;
  const [title, text] = trial ? [won.length ? tx('You won the auction') : tx('The auction is over'), [place ? tx('You came in at place {n}.', { n: place }) : '', tx('This was only a trial. Nothing was sent.')].filter(Boolean).join(' ')] : a.phase === 'cancelled' ? [tx('The auction was cancelled'), a.end_note ?? ''] : a.phase === 'closing' ? [tx('The time is up'), tx('The result is being worked out.')]
    : a.state === 'out' ? [a.phase === 'between' ? tx('Round {n} is over', { n: a.rules.round }) : tx('The auction is over'), outText(a.out_note)]
    : a.phase === 'between' ? (a.kind === 'two_envelope' ? [tx('The time is up'), tx('The technical part is evaluated first. Then the prices of the firms that passed are opened.')] : [tx('Round {n} is over', { n: a.rules.round }), [now && `${now.label}: ${now.big}${now.num ? '' : '.'} ${now.text}`, tx('The next round starts soon. Your last price stays valid.')].filter(Boolean).join(' ')])
    : a.given_up ? [won.length ? tx('The result no longer stands') : tx('The auction is over'), won.length ? tx('The buyer gave up the result of this auction. Your price there does not bind you any more.') : tx('The buyer gave up the result of this auction.')]
    : won.length ? [tx('You won the auction'), a.kind === 'sale' ? tx('You buy for {m}. The seller gets in touch with you about payment and collection.', { m: money(wonAll, a.currency) }) : shared ? tx('You supply {n} items for {m} in total. You hear from us when your order is ready.', { n: won.length, m: money(wonAll, a.currency) }) : second ? tx('You are paid the second lowest price: {m}. You hear from us when your order is ready.', { m: money(wonAll, a.currency) }) : one ? tx('{m} is binding. You hear from us when your order is ready.', { m: money(wonAll, a.currency) }) : tx('{n} prices, {m} in total. You hear from us when your order is ready.', { n: won.length, m: money(wonAll, a.currency) })]
    : a.next ? [tx('The first stage is over'), [place ? tx('You came in at place {n}.', { n: place }) : '', tx('The auction goes on with a second stage among the best firms. Your firm is not in it.')].filter(Boolean).join(' ')]
    : [tx('The auction is over'), [place ? tx('You came in at place {n}.', { n: place }) : '', one && a.items[0].last != null ? tx('Your last price was {m}.', { m: money(a.items[0].last, a.currency) }) : '', tx('The result with its reason comes to this page.')].filter(Boolean).join(' ')];
  return <section className="card ink flex items-center gap-4 px-6 py-5"><Icon size={34} aria-hidden className="shrink-0" /><div><h2 className="text-[20px]">{title}</h2>{text && <p className="text-muted">{text}</p>}{a.phase === 'ended' && a.end_note && !trial && <p className="text-muted">{tx('The buyer ended it early:')} {a.end_note}</p>}</div></section>;
}

/** One price for everything: type it or take a ready one, look at it once more, send it. */
function BidForm({ a, i, lines, put, auto }: { a: Live; i: Item; lines: Map<string, Line>; put: (item: string, amount: number | null, units: Record<string, number> | null, sure: boolean, saw?: number | null, more?: More) => Promise<boolean>; auto?: (lowest: number | null) => Promise<void> }) {
  const [text, setText] = useState(''), [ask, setAsk] = useState<number | null>(null), [busy, setBusy] = useState(false), [units, setUnits] = useState<Record<string, string> | null>(null), [limit, setLimit] = useState(''), box = useRef<HTMLInputElement>(null);
  const own = i.lines.map((id) => lines.get(id)).filter((l): l is Line => !!l), typed = units ? own.map((l) => parseNumber(units[l.id])) : [], sum = units ? (typed.some((p) => p === null || Number.isNaN(p)) ? NaN : Math.round(own.reduce((s, l, k) => s + Math.round(typed[k]! * 1e4) / 1e4 * l.qty, 0) * 100) / 100) : null;
  // Rate auction: the firm types its discount in percent, the price follows from the list.
  const list = a.kind === 'rate' ? i.list : undefined, typedRate = list && text.trim() ? parseNumber(text) : null, rateBad = typedRate !== null && (Number.isNaN(typedRate) || typedRate < 0 || typedRate >= 100);
  // Several criteria: the terms are part of the offer, and the most the firm may ask for follows from them.
  const up = a.kind === 'sale', crit = a.kind === 'criteria' ? a.rules.criteria : undefined, keys = termKeys(crit), [terms, setTerms] = useState<Partial<Record<TermKey, string>>>(() => Object.fromEntries(keys.map((k) => [k, String(i.terms?.[k] ?? crit![k]!.ref)]))), said = Object.fromEntries(keys.map((k) => [k, /^\d{1,4}$/.test((terms[k] ?? '').trim()) ? Number(terms[k]) : NaN])) as Terms, noTerm = keys.some((k) => Number.isNaN(said[k])), factor = crit && !noTerm ? termsFactor(crit, said) : 1, better = crit && !noTerm && i.terms ? factor < termsFactor(crit, i.terms) : false;
  const most = crit && i.max != null ? Math.floor((i.max / factor) * 100 + 1e-6) / 100 : i.max;
  const v = units ? sum : text.trim() ? (list ? (rateBad || typedRate === null ? NaN : byRate(typedRate, list)) : parseMoney(text) ?? NaN) : null, c = checkBid(v, { last: i.last, max: most }, a.rules, a.currency, up), target = (i.first != null ? Math.floor((i.first / factor) * 100 + 1e-6) / 100 : null) ?? (i.gap != null && i.last != null && i.place && i.place > 1 && !up ? Math.min(most ?? Infinity, Math.floor((((i.value ?? i.last) - i.gap) / factor) * 100 - 1) / 100) : null), from = up ? i.max ?? i.best ?? i.last ?? null : i.last ?? most ?? null;
  const pick = (n: number) => { setUnits(null); if (list) { const r = rateOf(n, list, true)!; setText(decimalInput(r)); setAsk(byRate(r, list)); } else { setText(decimalInput(n)); setAsk(n); } };
  // Somebody else may have moved the limit while this price stood here.
  useEffect(() => { if (ask !== null && most != null && (up ? ask < most : ask > most)) setAsk(null); }, [ask, most, up]);
  async function send() {
    setBusy(true);
    const ok = await put(i.id, units ? null : ask, units ? Object.fromEntries(own.map((l, k) => [l.id, typed[k]!])) : null, true, null, crit ? { terms: said } : undefined);
    setBusy(false); setAsk(null); if (ok) { setText(''); setUnits(null); } else box.current?.focus();
  }
  return (
    <form className="card px-5 py-5 sm:px-6" data-nodraft onSubmit={(e) => { e.preventDefault(); if (ask !== null) void send(); else if (c.ok && !noTerm) setAsk(v); }}>
      {crit && <fieldset className="mb-4 border-b border-border/60 pb-4"><legend className="text-[15px] font-semibold">{tx('Your terms')}</legend><div className="mt-2 flex flex-wrap gap-x-6 gap-y-3">{keys.map((k) => <label key={k} className="flex items-center gap-2"><span>{TERMS[k].name}</span><input inputMode="numeric" autoComplete="off" value={terms[k] ?? ''} onChange={(e) => { setTerms({ ...terms, [k]: e.target.value }); setAsk(null); }} className={`input w-20 text-end tabular-nums ${Number.isNaN(said[k]) ? 'border-danger' : ''}`} /><span className="text-muted">{TERMS[k].unit}</span></label>)}</div>
        <p className="mt-2 text-muted" aria-live="polite">{noTerm ? tx('Fill in every term with a whole number.') : v != null && v > 0 ? tx('With these terms {a} counts as {b}.', { a: money(v, a.currency), b: money(Math.round(v * factor * 100) / 100, a.currency) }) : factor === 1 ? tx('With these terms the price counts as it is.') : factor < 1 ? tx('With these terms the price counts {p} cheaper.', { p: pctText(fmtNum(Math.round((1 - factor) * 1e4) / 100, 2)) }) : tx('With these terms the price counts {p} dearer.', { p: pctText(fmtNum(Math.round((factor - 1) * 1e4) / 100, 2)) })}</p></fieldset>}
      <div className="grid grid-cols-1 gap-x-7 gap-y-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div><label htmlFor="bid" className="text-[15px] font-semibold">{list ? tx('Your discount on the list') : a.engine === 'sealed' ? tx('Your price') : tx('Your new price')}</label>
          <div className="mt-2 flex items-baseline gap-2.5"><input ref={box} id="bid" inputMode="decimal" autoComplete="off" readOnly={!!units} value={units ? (Number.isNaN(sum!) ? '' : amountInput(sum, 6)) : text} onChange={(e) => { setText(e.target.value); setAsk(null); }} className="input pressed h-[62px] text-end text-[30px] font-semibold tabular-nums tracking-[-0.03em] sm:text-[36px]" /><span className="text-[22px] text-muted">{list ? '%' : money(0, a.currency).replace(/[\d.,\s]/g, '')}</span></div>
          <p aria-live="polite" className={`mt-2 min-h-[21px] ${c.tone === 'danger' ? 'text-danger' : c.tone === 'warn' ? 'font-medium text-warn' : 'text-muted'}`}>{list && v === null ? tx('The list comes to {m}. Enter your discount in percent.', { m: money(list, a.currency) }) : list && rateBad ? tx('This is not a discount.') : list && c.ok ? `${tx('Your price becomes {m}.', { m: money(v, a.currency) })} ${c.text}` : c.text}</p></div>
        <div className="flex flex-col"><p className="text-[15px] font-semibold">{a.kind === 'sale' ? tx('Ready amounts') : tx('Ready steps')}</p>
          <div className="my-2 flex flex-wrap gap-2">{from !== null && [1, 2, 3].map((p) => <button key={p} type="button" className="btn-ghost min-h-[40px] flex-1 whitespace-nowrap sm:flex-none" onClick={() => pick(up ? Math.ceil(from * (1 + (p - 1) / 100) * 100 - 1e-6) / 100 : list ? byRate(Math.round((rateOf(from, list, true)! + p) * 100) / 100, list) : ready(from, p, most))}>{up ? (p === 1 ? tx('The least') : <>+{pctText(p - 1)}</>) : list ? tx('+{n} points', { n: p }) : <>−{pctText(p)}</>}</button>)}{crit && better && i.last != null && most != null && i.last <= most && <button type="button" className="btn-ghost min-h-[40px] whitespace-nowrap" onClick={() => pick(i.last!)}>{tx('Same price, better terms')}</button>}{!up && target !== null && target > 0 && <button type="button" className="btn-ghost min-h-[40px] whitespace-nowrap" onClick={() => pick(target)}>{i.gap != null ? tx('To place {n}', { n: i.place! - 1 }) : tx('To the best price')}</button>}</div>
          {ask !== null ? (
            <div className="mt-auto flex flex-wrap items-center gap-3 rounded-lg bg-gold/15 px-4 py-3"><span className="min-w-0 flex-1 basis-48"><b className="text-[19px] tabular-nums">{money(ask, a.currency)}</b> {list ? tx('({p} discount) is binding and cannot be taken back.', { p: pctText(fmtNum(rateOf(ask, list)!, 2)) }) : crit ? tx('with {terms} is binding and cannot be taken back.', { terms: termsText(said) }) : tx('is binding and cannot be taken back.')}</span><button className="btn-gold min-h-[46px] max-sm:w-full" disabled={busy}>{busy ? tx('Sending…') : tx('Confirm and send')}</button><button type="button" className="btn-ghost min-h-[46px] max-sm:w-full" onClick={() => setAsk(null)}>{tx('Cancel')}</button></div>
          ) : <button className="btn-gold mt-auto min-h-[52px] w-full text-[16px]" disabled={!c.ok || noTerm || a.phase !== 'live'}>{c.ok ? tx('Offer {m}', { m: money(v, a.currency) }) : tx('Give a price')}</button>}</div>
      </div>
      {(auto || (own.length > 1 && !list)) && (
        <div className="mt-4 space-y-2 border-t border-border/60 pt-3">
          {auto && (i.auto != null ? <p className="flex flex-wrap items-center gap-3 rounded-lg bg-ok/15 px-3 py-2"><span className="flex-1 basis-60"><Check size={15} aria-hidden className="me-1.5 inline" />{tx('On: the system goes down for you, never below {m}.', { m: money(i.auto, a.currency) })}</span><button type="button" className="btn-ghost" onClick={() => void auto(null)}>{tx('Turn off')}</button></p> : (
            <details><summary className="cursor-pointer text-muted">{tx('Let the system go down for me')}</summary><div className="mt-2.5 flex flex-wrap items-center gap-2.5"><label htmlFor="limit">{tx('My lowest price')}</label><input id="limit" className="input w-40 text-end tabular-nums" inputMode="decimal" autoComplete="off" value={limit} onChange={(e) => setLimit(e.target.value)} /><button type="button" className="btn-ghost" disabled={!(parseMoney(limit)! > 0)} onClick={() => void auto(parseMoney(limit))}>{tx('Switch on')}</button></div>
              <p className="mt-2 text-[12px] text-muted">{tx('When you are not ahead, it goes down step by step until you are, and it stops at your limit. Nobody sees your limit.')}</p></details>))}
          {own.length > 1 && !list && <details open={!!units} onToggle={(e) => { const o = e.currentTarget.open; setUnits((u) => (o ? u ?? Object.fromEntries(own.map((l) => [l.id, decimalInput(i.units?.[l.id] ?? l.last)])) : null)); setAsk(null); }}><summary className="cursor-pointer text-muted">{tx('Change the unit prices one by one')}</summary>
            {units && <ul className="mt-2 divide-y divide-border/60">{own.map((l, k) => <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_130px] items-center gap-3 py-2 sm:grid-cols-[minmax(0,1fr)_100px_140px_130px]"><span className="min-w-0">{l.item}{l.size && <span className="text-muted"> {l.size}</span>}</span><span className="hidden text-end tabular-nums text-muted sm:block">{fmtNum(l.qty)} {l.unit}</span><input className={`input text-end tabular-nums ${Number.isNaN(typed[k]) ? 'border-danger' : ''}`} inputMode="decimal" autoComplete="off" aria-label={tx('Unit price of {item}', { item: l.item })} value={units[l.id] ?? ''} onChange={(e) => { setUnits({ ...units, [l.id]: e.target.value }); setAsk(null); }} /><span className="hidden text-end tabular-nums sm:block">{typed[k] === null || Number.isNaN(typed[k]) ? '—' : money(typed[k]! * l.qty, a.currency)}</span></li>)}</ul>}</details>}
        </div>)}
    </form>);
}

/** Dutch and Japanese: the price comes by itself, one button answers it. */
function OneButton({ a, i, at, put, leave, big }: { a: Live; i: Item; at: number; put: (item: string, amount: null, units: null, sure: boolean, saw: number | null) => Promise<boolean>; leave?: () => Promise<void>; big?: boolean }) {
  const [ask, setAsk] = useState<number | null>(null), [busy, setBusy] = useState(false), [out, setOut] = useState(false), left = useLeft(i.next_in, at, a.phase === 'live'), tall = big ? 'min-h-[60px] text-[18px]' : 'min-h-[44px]';
  const go = async (saw: number) => { setBusy(true); await put(i.id, null, null, false, saw); setBusy(false); setAsk(null); };
  if (i.over) return <p className={i.won ? 'font-medium text-ok' : 'text-muted'}>{i.won ? tx('It is yours for {m}.', { m: money(i.price, a.currency) }) : a.engine === 'dutch' ? tx('Another firm was faster, or the price reached its end.') : tx('This item is decided.')}</p>;
  if (a.engine === 'dutch') return ask !== null ? (
    <div className="flex flex-wrap items-center gap-3 rounded-lg bg-gold/15 px-4 py-3"><span className="flex-1 basis-52">{tx('You take the order for')} <b className="text-[19px] tabular-nums">{money(ask, a.currency)}</b></span><button className={`btn-gold max-sm:w-full ${tall}`} disabled={busy} onClick={() => void go(ask)}>{tx('Yes, I accept')}</button><button className="btn-ghost min-h-[44px] max-sm:w-full" onClick={() => setAsk(null)}>{tx('Cancel')}</button></div>
  ) : <div className="space-y-2.5"><button className={`btn-gold w-full ${tall}`} disabled={busy || a.phase !== 'live' || i.price == null} onClick={() => setAsk(i.price!)}>{tx('I do it for {m}', { m: money(i.price, a.currency) })}</button>{big && <p className="text-muted">{tx('If you wait, the price rises, but another firm may accept before you.')}</p>}</div>;
  if (!i.still_in || out) return <p className="text-muted">{tx('You are out. You can follow the rest here.')}</p>;
  if (i.confirmed) return <p className="flex flex-wrap items-center gap-x-4 gap-y-1"><b className="flex items-center gap-1.5 text-[16px] text-ok"><Check size={18} aria-hidden />{tx('You are in this round.')}</b><span className="text-muted">{left !== null && tx('New price in {n} s', { n: Math.ceil(left) })}</span></p>;
  return <div className="space-y-2.5"><div className="flex flex-wrap gap-3"><button className={`btn-gold flex-[2_1_200px] ${tall}`} disabled={busy || a.phase !== 'live'} onClick={() => void go(i.step!)}>{tx('I am in at {m}', { m: money(i.price, a.currency) })}</button>{leave && <button className={`btn-ghost flex-[1_1_140px] ${tall}`} disabled={busy} onClick={() => { setOut(true); void leave(); }}>{tx('I am out')}</button>}</div>{big && <p className="text-muted">{tx('If you do not answer before the time is up, you are out.')}</p>}</div>;
}
const ClockedItems = ({ a, at, lines, may, put, leave }: { a: Live; at: number; lines: Map<string, Line>; may: boolean; put: (item: string, amount: null, units: null, sure: boolean, saw: number | null) => Promise<boolean>; leave?: (id: string) => Promise<void> }) => (
  <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">{a.items.map((i) => { const l = i.lines.length === 1 ? lines.get(i.lines[0]) : undefined; return (
    <li key={i.id} className="card space-y-3 p-4"><div className="flex items-baseline justify-between gap-3"><h3 className="text-[15px]">{i.name}</h3>{!i.over && <Left left={i.next_in} at={at} run={a.phase === 'live'} className="text-[17px] !text-ink" />}</div><p className="flex flex-wrap items-baseline gap-x-3"><b className="text-[26px] font-semibold tabular-nums tracking-[-0.03em]">{money(i.price, a.currency)}</b>{l && i.price != null && <span className="tabular-nums text-muted">{fmtNum(l.qty)} {l.unit} × {money(i.price / l.qty, a.currency)}</span>}</p>{(may || i.over) && <OneButton a={a} i={i} at={at} put={put} leave={leave && (() => leave(i.id))} />}</li>); })}</ul>);

/** A price for every item or lot. Only the changed ones are sent, each as its own bid. */
function ManyItems({ a, lines, may, put }: { a: Live; lines: Map<string, Line>; may: boolean; put: (item: string, amount: number | null, units: Record<string, number> | null, sure: boolean) => Promise<boolean> }) {
  const [text, setText] = useState<Record<string, string>>({}), [ask, setAsk] = useState(false), [busy, setBusy] = useState(0);
  const rows = a.items.map((i) => {
    // Rate auction: a discount in percent is typed, the price follows from the list of the item.
    const list = a.kind === 'rate' ? i.list : undefined, l = !list && i.lines.length === 1 ? lines.get(i.lines[0]) : undefined, t = (text[i.id] ?? '').trim(), r = list && t ? parseNumber(t) : null;
    const n = !t ? null : list ? (r === null || Number.isNaN(r) || r < 0 || r >= 100 ? NaN : r) : l ? parseNumber(t) : parseMoney(t) ?? NaN, v = n === null || Number.isNaN(n) ? n : list ? byRate(n, list) : l ? Math.round(Math.round(n * 1e4) / 1e4 * l.qty * 100) / 100 : n;
    return { i, l, n, v, list, c: checkBid(v, i, a.rules, a.currency, a.kind === 'sale'), unit: (x?: number, up = false) => (x == null ? null : list ? rateOf(x, list, up) : l ? Math.round((x / l.qty) * 1e4) / 1e4 : x) };
  });
  const changed = rows.filter((r) => r.v !== null), good = changed.filter((r) => r.c.ok), bad = changed.length - good.length, sum = a.items.reduce((s, i) => s + (good.find((g) => g.i.id === i.id)?.v ?? i.last ?? 0), 0);
  const all = (p: number) => { setAsk(false); setText(Object.fromEntries(rows.map(({ i, l, unit, list }) => { const base = a.kind === 'sale' ? i.max ?? i.last : i.last ?? i.max; if (base == null) return [i.id, text[i.id] ?? '']; if (list) return [i.id, decimalInput(Math.round((unit(base, true)! + p) * 100) / 100)]; if (a.kind === 'sale') return [i.id, i.lead ? '' : decimalInput(Math.ceil(unit(base * (1 + (p - 1) / 100))! * (l ? 1e4 : 100) - 1e-6) / (l ? 1e4 : 100))]; const top = i.max ?? Infinity, u = unit(Math.min(base * (1 - p / 100), top), true)!; return [i.id, decimalInput(Math.floor(u * (l ? 1e4 : 100) + 1e-6) / (l ? 1e4 : 100))]; }))); };
  async function send() {
    const sent: string[] = [];
    for (const r of good) { setBusy(sent.length + 1); if (!(await put(r.i.id, r.l ? null : r.v, r.l ? { [r.l.id]: r.n! } : null, true))) break; sent.push(r.i.id); }
    setBusy(0); setAsk(false); setText((t) => Object.fromEntries(Object.entries(t).filter(([id]) => !sent.includes(id))));
  }
  const head = a.level === 5 ? tx('Best price') : a.level === 1 || a.kind === 'traffic_light' ? tx('Your standing') : tx('Your place');
  return (
    <form data-nodraft onSubmit={(e) => { e.preventDefault(); if (!good.length || bad) return; if (ask) void send(); else setAsk(true); }}>
      <section className="card overflow-hidden"><div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pb-2 pt-3.5"><h2 className="text-[15px]">{a.kind === 'rate' ? tx('Your discounts on the list') : tx('Your prices')}</h2><span className="text-[12px] text-muted">{a.kind === 'rate' ? tx('In percent. Change only the discounts you want to raise') : a.kind === 'sale' ? tx('Change only the prices you want to raise') : tx('Change only the prices you want to lower')}</span></div>
        <ul className="divide-y divide-border/70 border-t border-border/70">{rows.map(({ i, l, v, n, c, unit, list }) => { const s = standing(a, i); return (
          <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_140px] items-center gap-x-4 gap-y-1.5 px-4 py-2.5 md:grid-cols-[minmax(0,1fr)_90px_120px_150px_130px_120px]">
            <span className="min-w-0"><b className="font-medium">{i.name}</b>{l?.size && !i.name.includes(l.size) && <span className="text-muted"> {l.size}</span>}{i.lines.length > 1 && <span className="block text-[12px] text-muted">{tx('{n} line items', { n: i.lines.length })}</span>}</span>
            <span className="text-end tabular-nums text-muted max-md:order-3 max-md:text-start">{l ? `${fmtNum(l.qty)} ${l.unit}` : ''}<span className="ms-2.5 md:hidden"><span className="sr-only">{head}: </span><Pill tone={s.tone ?? 'muted'} dot={false}>{s.big}</Pill></span></span><span className="text-end tabular-nums text-muted max-md:hidden">{list ? (i.last == null ? '—' : pctText(fmtNum(unit(i.last)!, 2))) : money(unit(i.last), a.currency)}</span>
            <input className={`input text-end tabular-nums ${v !== null && !c.ok ? 'border-danger' : ''}`} inputMode="decimal" autoComplete="off" disabled={!may} value={text[i.id] ?? ''} placeholder={decimalInput(unit(i.last))} aria-label={list ? tx('New discount of {item}', { item: i.name }) : tx('New price of {item}', { item: i.name })} onChange={(e) => { setText({ ...text, [i.id]: e.target.value }); setAsk(false); }} />
            <span className="text-end tabular-nums max-md:order-4">{money(v !== null && !Number.isNaN(n) ? v : i.last, a.currency)}</span>
            <span className="max-md:hidden"><span className="sr-only">{head}: </span><Pill tone={s.tone ?? 'muted'} dot={false}>{s.big}</Pill></span>
            {v !== null && (!c.ok || c.tone === 'warn') && <p className={`col-span-full text-[12px] max-md:order-6 ${c.ok ? 'text-warn' : 'text-danger'}`}>{list && Number.isNaN(v) ? tx('This is not a discount.') : l && i.max != null && !c.ok && !Number.isNaN(v) ? (a.kind === 'sale' ? tx('At least {m} per unit', { m: money(Math.ceil(unit(i.max)! * 1e4) / 1e4, a.currency, 4) }) : tx('At most {m} per unit', { m: money(Math.floor(unit(i.max)! * 1e4) / 1e4, a.currency, 4) })) : c.text}</p>}
          </li>); })}</ul></section>
      {may && (
        <div className="card ink sticky bottom-3 z-20 mt-4 flex flex-wrap items-center gap-x-5 gap-y-2.5 px-4 py-3 max-sm:gap-x-3 sm:px-5 sm:py-3.5"><span className="min-w-0 flex-1 basis-52 max-sm:basis-full"><span className="text-muted">{tx('New total')}</span> <b className="ms-2 whitespace-nowrap text-[22px] font-semibold tabular-nums tracking-[-0.03em]">{money(sum || null, a.currency)}</b></span>
          {!ask && <span className="flex gap-2">{[1, 2, 3].map((p) => <button key={p} type="button" className="btn-ghost whitespace-nowrap" onClick={() => all(p)}><span className="max-sm:hidden">{tx('All')}&nbsp;</span>{a.kind === 'sale' ? (p === 1 ? tx('the least') : <>+{pctText(p - 1)}</>) : a.kind === 'rate' ? tx('+{n} points', { n: p }) : <>−{pctText(p)}</>}</button>)}</span>}
          {ask ? <span className="flex flex-wrap items-center gap-2 max-sm:w-full"><span className="text-muted">{tx('Binding, cannot be taken back.')}</span><button className="btn-gold min-h-[44px] max-sm:flex-1" disabled={busy > 0}>{busy ? tx('{n} of {m}', { n: busy, m: good.length }) : tx('Confirm and send')}</button><button type="button" className="btn-ghost min-h-[44px]" onClick={() => setAsk(false)}>{tx('Cancel')}</button></span>
            : <button className="btn-gold min-h-[44px] max-sm:flex-1" disabled={!good.length || bad > 0}>{good.length ? tx('Offer {n} prices', { n: good.length }) : a.kind === 'rate' ? tx('Give a discount') : tx('Give a price')}</button>}
        </div>)}
    </form>);
}

/** Every price without a name (level 7). */
function Everybody({ a, i }: { a: Live; i: Item }) {
  const end = Date.parse(a.ended_at ?? a.now) / 1000, own = (i.bids ?? []).filter((b) => b.amount != null && b.taken_back !== 'yes').map((b) => [Date.parse(b.at) / 1000, b.amount!] as [number, number]);
  const up = a.kind === 'sale'; let low = up ? 0 : Infinity; const best = i.history!.filter((h) => ((up ? h.amount > low : h.amount < low) ? ((low = h.amount), true) : false)).map((h) => [Date.parse(h.at) / 1000, h.amount] as [number, number]);
  return (
    <section className="card p-4"><h2 className="text-[15px]">{tx('All prices, without names')}</h2>
      <div className="mt-2 grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_220px]"><RaceChart height={230} from={Date.parse(a.starts_at) / 1000} to={Math.max(end, Date.parse(a.ends_at ?? a.now) / 1000)} now={end} money={(v) => money(v, a.currency, 0)} lines={[{ key: 'best', name: tx('Best price'), color: '#1f6fb2', points: best }, { key: 'own', name: tx('Your price'), color: '#f05c1c', points: own, bold: true }]} />
        <ol className="max-h-[230px] space-y-1 overflow-y-auto">{i.all!.map((x, k) => <li key={k} className={`flex justify-between rounded px-2.5 py-1 tabular-nums ${x.mine ? 'bg-gold/15 font-semibold' : ''}`}><span>{k + 1}. {x.mine && tx('You')}</span><span>{money(x.amount, a.currency)}</span></li>)}</ol></div>
    </section>);
}

function History({ a, back }: { a: Live; back?: (bid: number, reason: string) => Promise<void> }) {
  const [open, setOpen] = useState<number | null>(null), [why, setWhy] = useState(''), many = a.items.length > 1;
  const rows = a.items.flatMap((i) => (i.bids ?? []).map((b, k, all) => ({ ...b, i, before: all.slice(0, k).reverse().find((x) => x.taken_back !== 'yes')?.amount, newest: k === all.length - 1 }))).sort((x, y) => y.id - x.id);
  return (
    <section className="card overflow-hidden"><h2 className="px-4 pb-2 pt-3.5 text-[15px]">{tx('Prices you gave')}</h2>
      {rows.length === 0 ? <p className="px-4 pb-4 text-muted">{tx('None yet.')}</p> : (
        <ul className="max-h-[340px] divide-y divide-border/60 overflow-y-auto border-t border-border/60">{rows.map((b) => (
          <li key={b.id} className="px-4 py-2"><div className="flex flex-wrap items-baseline gap-x-3"><span className="w-[62px] text-[12px] tabular-nums text-muted">{b.by === 'start' ? 'RFQ' : fmtTime(b.at)}</span><b className={`flex-1 font-semibold tabular-nums ${b.taken_back === 'yes' ? 'line-through opacity-60' : ''}`}>{money(b.amount, a.currency)}{b.qty != null && <span className="font-normal text-muted"> · {fmtNum(b.qty, 4)} {b.i.unit} × {unitMoney((b.amount ?? 0) / b.qty, a.currency)}</span>}{many && <span className="block text-[12px] font-normal text-muted">{b.i.name}</span>}{a.kind === 'criteria' && b.terms && <span className="block text-[12px] font-normal text-muted">{termsText(b.terms)}</span>}</b>
            <span className="text-[12px] text-muted">{b.taken_back === 'yes' ? tx('Taken back') : b.taken_back === 'asked' ? tx('You asked to take it back') : b.by === 'start' ? tx('First price') : a.engine === 'japanese' || a.engine === 'brazil' ? tx('Round {n}', { n: b.stage }) : a.engine === 'yankee' ? '' : a.kind === 'sale' ? (b.before && b.amount && b.amount > b.before ? tx('{m} more', { m: money(b.amount - b.before, a.currency) }) : '') : b.before && b.amount && b.amount < b.before ? tx('{p} lower', { p: lower(b.before, b.amount) }) : ''}{b.by === 'auto' && ` · ${tx('by the system')}`}{b.by === 'buyer' && ` · ${tx('entered by the buyer')}`}</span>
            {back && b.newest && b.by !== 'start' && !b.taken_back && <button type="button" className="text-[12px] underline" onClick={() => setOpen(open === b.id ? null : b.id)}>{tx('A mistake?')}</button>}</div>
            {open === b.id && back && <form className="mt-2 flex flex-wrap gap-2" data-nodraft onSubmit={(e) => { e.preventDefault(); void back(b.id, why).then(() => { setOpen(null); setWhy(''); }); }}><input className="input flex-1 basis-48" value={why} onChange={(e) => setWhy(e.target.value)} minLength={3} maxLength={500} required placeholder={tx('What went wrong?')} aria-label={tx('Reason')} /><button className="btn-ghost">{tx('Ask to take it back')}</button></form>}
          </li>))}</ul>)}
    </section>);
}
