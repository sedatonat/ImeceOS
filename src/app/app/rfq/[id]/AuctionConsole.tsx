'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Bell, Check, Clock, Maximize2, Pause, Play, RotateCcw, Square, UserMinus, UserPlus, WifiOff } from 'lucide-react';
import RaceChart from '@/components/RaceChart';
import RfqTalk from '@/components/RfqTalk';
import { Left, useLeft } from '@/components/TimeLeft';
import { byClock, byQty, kindOf, ready, refusal, span, type BidAnswer } from '@/lib/auction';
import { clockLine, colours, happened, leader, lines as raceLines, merge, moves, order, planTexts, stale, sums, type AuctionBoard, type AuctionFirm, type BoardItem } from '@/lib/auction-board';
import { dbMessage } from '@/lib/db-message';
import { fmtDateTimeS, fmtDay, fmtNum, fmtTime, decimalInput } from '@/lib/format';
import { parseMoney, parseNumber } from '@/lib/number';
import { createClient } from '@/lib/supabase/client';
import { lower, money, unitMoney } from '@/lib/supplier';
import { L, tx } from '@/lib/tx';
import { actWithMails, giveUpAuction, remindAuction } from '../auction-actions';
import { sayToFirm } from '../invite-actions';
import { BidTable, Cell, Events, Items, LevelCard, Packages, Ranking, Result, SeeScreen, Tech } from './AuctionPieces';

type Ask = 'pause' | 'longer' | 'end' | 'cancel' | 'manager' | null;
const WHY: string[] = L(['Connection trouble', 'The firms asked for it', 'A document changed']), MORE = [300, 600, 900, 1800, 3600, 86400];
const rpc = async <T,>(f: string, p: Record<string, unknown>): Promise<{ data?: T; bad?: string }> => { const { data, error } = await createClient().rpc(f, p); return error ? { bad: dbMessage(error.message) } : { data: data as T }; };

/** The running auction for its manager. The page asks the database for what is new; every button acts at once, and the clock of the database decides. */
export default function AuctionConsole({ first, rfq, lines, may, base, again }: {
  first: AuctionBoard; rfq: string; lines: { id: string; name: string; qty: number; unit: string }[]; may: { change: boolean; giveUp: boolean; award: boolean }; base: string; /** another auction may be prepared now */ again: boolean;
}) {
  const [{ b, at }, set] = useState({ b: first, at: 0 }), [lost, setLost] = useState(false), [say, setSay] = useState<{ ok: boolean; text: string } | null>(null), [ask, setAsk] = useState<Ask>(null), [busy, setBusy] = useState(false), router = useRouter(), now = useRef(first), id = first.auction.id;
  const [firm, setFirm] = useState<string | null>(null), [itemId, setItem] = useState(first.items[0]?.id ?? ''), [table, setTable] = useState(false), [to, setTo] = useState<string | null>(null), talk = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null);
  const pull = useCallback(async (): Promise<AuctionBoard | null> => {
    const t = performance.now(), old = now.current, get = (all: boolean) => rpc<AuctionBoard>('rfq_auction_board', { p_id: id, p_bid: all ? 0 : old.bids[old.bids.length - 1]?.id ?? 0, p_log: all ? 0 : old.log[old.log.length - 1]?.id ?? 0 });
    try {
      let r = await get(false);
      if (r.data?.due) { await rpc('rfq_auction_tick', { p_id: id }); r = await get(false); }
      let d = r.data;
      if (!d) { setLost(true); return null; }
      if (stale(old, d)) d = (await get(true)).data ?? d; else d = merge(old, d);
      setLost(false); now.current = d; set({ b: d, at: (t + performance.now()) / 2 });
      if (old.phase !== d.phase && ['ended', 'cancelled', 'live'].includes(d.phase)) router.refresh();
      return d;
    } catch { setLost(true); return null; }
  }, [id, router]);
  useEffect(() => {
    let stop = false, t: ReturnType<typeof setTimeout>;
    const wait = (x: AuctionBoard | null) => (!x ? 2500 : document.visibilityState !== 'visible' ? 10_000 : x.phase === 'live' || x.phase === 'closing' ? (byClock(x.engine) || (x.left ?? 999) < 130 ? 1000 : 1800) : x.phase === 'soon' ? (Date.parse(x.auction.starts_at!) - Date.parse(x.now) < 90_000 ? 1500 : 8000) : x.phase === 'paused' || x.phase === 'between' ? 3000 : 30_000);
    const loop = async () => { clearTimeout(t); const x = await pull(); if (!stop) t = setTimeout(loop, wait(x)); }, seen = () => { if (document.visibilityState === 'visible') void loop(); };
    void loop(); document.addEventListener('visibilitychange', seen);
    return () => { stop = true; clearTimeout(t); document.removeEventListener('visibilitychange', seen); };
  }, [pull]);

  // A word of success is read once, a refusal stays until the next step.
  useEffect(() => { if (!say?.ok) return; const t = setTimeout(() => setSay(null), 9000); return () => clearTimeout(t); }, [say]);

  const a = b.auction, k = kindOf(a.kind), cur = a.currency, run = b.phase === 'live', live = run || b.phase === 'paused', over = b.phase === 'ended' || b.phase === 'cancelled', clocked = byClock(b.engine), shared = byQty(b.engine), rises = b.engine === 'dutch' || b.engine === 'yankee', sale = a.kind === 'sale', one = b.items.length === 1, item = b.items.find((i) => i.id === itemId) ?? b.items[0], act = b.mine && may.change;
  const colour = useMemo(() => colours(b), [b.firms.length, b.bids.filter((x) => x.by === 'start').length]), list = useMemo(() => moves(b), [b.bids, b.log]), events = useMemo(() => happened(b, list), [b, list]), names = useMemo(() => Object.fromEntries(first.firms.map((f) => [f.vendor, f.name])), [first]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = sums(b, b.items), inside = b.firms.filter((f) => f.state === 'in'), ranked = order(b, item.id).filter((f) => f.state === 'in'), picked = b.firms.find((f) => f.vendor === firm) ?? ranked[1] ?? ranked[0], open = b.strikes.filter((s) => s.accepted === null), put = { ok: (text: string) => setSay({ ok: true, text }), bad: (text: string) => setSay({ ok: false, text }) };

  async function go(what: string, p: Record<string, unknown> = {}, done?: string) {
    setBusy(true); setSay(null);
    const r = what === 'cancel' || what === 'next_round' ? await actWithMails(rfq, id, what, p) : { error: (await rpc('rfq_auction_act', { p_id: id, p_act: what, p })).bad };
    await pull(); setBusy(false);
    if (r.error) put.bad(r.error); else { setAsk(null); const said = 'said' in r ? r.said : ''; if (done || said) put.ok([done, said].filter(Boolean).join(' ')); }
    return !r.error;
  }
  const write = (v: string) => { setTo(v); talk.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
  const phase = { draft: '', waiting: '', soon: tx('On the calendar'), live: tx('Live'), paused: tx('Paused'), closing: tx('The time is up'), between: a.kind === 'two_envelope' ? tx('The time is up') : tx('Between two rounds'), ended: tx('The auction is over'), cancelled: tx('Cancelled') }[b.phase];
  const best = one ? leader(b, item.id) : undefined, got = inside.filter((f) => f.gave).length, accepted = inside.filter((f) => f.accepted_at).length, left = clocked ? Math.min(...b.items.filter((i) => !i.over).map((i) => i.next_in ?? Infinity)) : b.left ?? undefined;
  const openFirst = b.firms.flatMap((f) => (f.state === 'in' && f.first && Object.keys(f.first).length === b.items.length ? [{ v: Object.values(f.first).reduce((t, x) => t + x, 0), cur: f.currency ?? cur }] : [])), ranks = openFirst.every((x) => x.cur === cur) ? openFirst.map((x) => x.v).sort((x, y) => x - y) : [];

  return (
    <div ref={root} className="space-y-4 p-4 text-[13px] sm:p-6 [&:fullscreen]:overflow-auto [&:fullscreen]:bg-canvas">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <p className="flex min-w-0 flex-1 basis-72 flex-wrap items-center gap-x-2"><span className={`inline-flex items-center gap-1.5 font-semibold ${run ? 'text-gold' : ''}`}>{run && <i aria-hidden className="h-2.5 w-2.5 animate-pulse rounded-full bg-gold" />}{phase}</span><span className="text-muted">{[k.name, a.number, b.parent ? tx('second stage of {no}', { no: b.parent }) : null, b.manager ? tx('Auction manager: {name}', { name: b.manager }) : null].filter(Boolean).join(' · ')}</span>{lost && <span className="inline-flex items-center gap-1.5 text-danger"><WifiOff size={14} aria-hidden />{tx('Connection lost, trying again')}</span>}</p>
        {act && !over && (
          <div className="flex flex-wrap gap-2 max-sm:w-full [&>*]:max-sm:flex-1">
            {b.phase === 'soon' && <><button className="btn-gold min-h-[40px]" disabled={busy} onClick={() => void go('start_now', {}, tx('The auction has started.'))}><Play size={15} aria-hidden />{tx('Start it now')}</button>{!a.parent_id && <Link href={`${base}&duzenle=1`} className="btn-ghost min-h-[40px]">{tx('Change the plan')}</Link>}</>}
            {b.phase === 'paused' ? <button className="btn-gold min-h-[40px]" disabled={busy} onClick={() => void go('resume')}><Play size={15} aria-hidden />{tx('Go on')}</button> : run && <button className="btn-ghost min-h-[40px]" aria-expanded={ask === 'pause'} onClick={() => setAsk(ask === 'pause' ? null : 'pause')}><Pause size={15} aria-hidden />{tx('Pause')}</button>}
            {live && !clocked && b.engine !== 'turns' && <button className="btn-ghost min-h-[40px]" aria-expanded={ask === 'longer'} onClick={() => setAsk(ask === 'longer' ? null : 'longer')}><Clock size={15} aria-hidden />{tx('More time')}</button>}
            {live && <button className="btn-ghost min-h-[40px]" aria-expanded={ask === 'end'} onClick={() => setAsk(ask === 'end' ? null : 'end')}><Square size={14} aria-hidden />{tx('End it')}</button>}
          </div>)}
        {live && <button type="button" className="btn-ghost min-h-[40px] !px-3 max-md:hidden" aria-label={tx('Full screen')} title={tx('Full screen')} onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen?.())}><Maximize2 size={15} aria-hidden /></button>}
      </div>

      {ask && act && <Reason key={ask} what={ask} busy={busy} rfq={rfq} me={a.manager} go={go} close={() => setAsk(null)} />}
      {say && <p role={say.ok ? 'status' : 'alert'} className={`rounded-lg px-4 py-2.5 ${say.ok ? 'bg-ok/15' : 'bg-danger/15'}`}>{say.ok && <Check size={15} aria-hidden className="me-1.5 inline" />}{say.text}</p>}
      {open.map((s) => <section key={s.bid} className="card flex flex-wrap items-center gap-3 border-s-4 border-warn px-4 py-3"><RotateCcw size={18} aria-hidden className="text-warn" /><p className="min-w-0 flex-1 basis-64"><b className="font-medium">{tx('{name} wants to take back {m}', { name: names[s.vendor] ?? '—', m: money(b.bids.find((x) => x.id === s.bid)?.score, cur) })}</b><span className="block text-muted">{s.reason}</span></p>{act && <span className="flex gap-2"><button className="btn-gold" disabled={busy} onClick={() => void go('strike', { bid: s.bid, ok: true }, tx('The bid is struck out.'))}>{tx('Strike it out')}</button><button className="btn-ghost" disabled={busy} onClick={() => void go('strike', { bid: s.bid, ok: false })}>{tx('It stays')}</button></span>}</section>)}

      {over && <Result b={b} rfq={rfq} award={may.award} base={base}>{again && <Link href={`${base}&yeni=1`} className="btn-gold min-h-[46px]">{tx('Prepare a new auction')}</Link>}</Result>}
      {b.phase === 'closing' && <section className="card ink px-5 py-4"><h2 className="text-[20px]">{tx('The time is up')}</h2><p className="text-muted">{tx('The result is being worked out.')}</p></section>}
      {b.phase === 'between' && <Between b={b} busy={busy} act={act} go={go} base={base} />}

      {b.phase === 'soon' && (
        <section className="card ink grid grid-cols-2 gap-y-4 py-4 md:grid-cols-4">
          <Cell label={tx('The auction starts in')} text={fmtDateTimeS(a.starts_at)}><Left left={(Date.parse(a.starts_at!) - Date.parse(b.now)) / 1000} at={at} run /></Cell>
          <Cell label={tx('Accepted the rules')} text={accepted < inside.length ? tx('{n} firms have not answered', { n: inside.length - accepted }) : tx('Everybody is ready')} tone={inside.length && accepted === inside.length ? 'ok' : undefined}>{accepted} / {inside.length}</Cell>
          <Cell label={tx('Best first price')} text={ranks.length > 1 ? (sale ? tx('Lowest {m}', { m: money(ranks[0], cur, 0) }) : tx('Highest {m}', { m: money(ranks[ranks.length - 1], cur, 0) })) : ''}>{money(sale ? ranks[ranks.length - 1] : ranks[0], cur, 0)}</Cell>
          <Cell label={tx('Target')} text={tx('Firms do not see the amount.')}>{money(total.target, cur, 0)}</Cell>
        </section>)}
      {live && (
        <section className="card ink grid grid-cols-2 gap-y-4 py-4 md:grid-cols-5">
          {b.turn && !b.turn.over ? <Cell label={tx('Whose turn')} text={b.phase === 'paused' ? tx('Paused') : [b.firms.find((f) => f.vendor === b.turn!.vendor)?.name, tx('Round {n} of {m}', { n: b.turn.round, m: a.rounds }), tx('{n} of {m} firms', { n: b.turn.pos ?? 0, m: b.turn.n })].filter(Boolean).join(' · ')}><Left left={b.turn.next_in} at={at} run={run} /></Cell> :
          <Cell label={rises ? tx('Until the next price') : clocked ? tx('Time to answer') : a.rounds > 1 ? tx('Time left in round {n} of {m}', { n: a.round, m: a.rounds }) : tx('Time left')} text={b.phase === 'paused' ? tx('Paused') : clocked ? (!rises && one ? tx('Round {n}', { n: item.k ?? 1 }) : '') : <Ending b={b} at={at} />}><Left left={left === Infinity ? undefined : left} at={at} run={run} zero={a.random_s ? tx('Any second') : undefined} /></Cell>}
          {shared ? <Cell label={one ? tx('Price of one unit') : tx('Decided items')} text={one ? (b.engine === 'yankee' ? (item.limit ? tx('Upper limit {m}', { m: unitMoney(item.limit, cur) }) : '') : tx('{n} firms are in', { n: item.inside ?? 0 })) : ''}>{one ? unitMoney(item.price, cur) : `${b.items.filter((i) => i.over).length} / ${b.items.length}`}</Cell>
            : clocked ? <Cell label={one ? tx('The price now') : tx('Decided items')} text={one ? (b.engine === 'dutch' ? (item.winner ? '' : tx('Nobody has taken it yet')) : tx('{n} firms are in', { n: item.inside ?? 0 })) : ''}>{one ? money(item.price, cur, 0) : `${b.items.filter((i) => i.over).length} / ${b.items.length}`}</Cell>
            : b.hidden ? <Cell label={tx('Prices put in')} text={tx('Closed until the end of the round')}>{got} / {inside.length}</Cell>
            : <Cell label={a.kind === 'criteria' ? tx('Best value') : one ? tx('Best price') : tx('Best prices together')} text={one ? best?.name ?? '' : tx('{n} of {m} items have a price', { n: total.priced, m: b.items.length })}>{money(total.best, cur, 0)}</Cell>}
          {shared ? <Cell label={b.engine === 'yankee' ? tx('Placed') : tx('Offered now')} text={one ? tx('of {n} needed', { n: fmtNum(item.need ?? 0, 4) }) : tx('items that are covered')} tone={one && (item.taken ?? 0) >= (item.need ?? Infinity) ? 'ok' : undefined}>{one ? fmtNum(item.taken ?? 0, 4) : `${b.items.filter((i) => (i.taken ?? 0) >= (i.need ?? Infinity)).length} / ${b.items.length}`}</Cell> : sale ? <Cell label={tx('More than the first price')} text={total.first ? tx('first price {m}', { m: money(total.first, cur, 0) }) : ''} tone={(total.saved ?? 0) > 0 ? 'ok' : undefined}>{money(total.saved, cur, 0)}</Cell> :
          <Cell label={tx('Gain on the first price')} text={b.hidden ? '' : clocked && one ? (item.first_best && item.price ? tx('first price {m}', { m: money(item.first_best, cur, 0) }) : '') : clocked && !total.saved ? '' : total.first && total.best && total.best < total.first ? tx('{p} below the first price', { p: lower(total.first, total.best) }) : tx('nobody went down yet')} tone={(clocked && one ? item.first_best && item.price && item.price < item.first_best : (total.saved ?? 0) > 0 && !b.hidden) ? 'ok' : undefined}>{b.hidden ? '—' : clocked && one ? (item.first_best && item.price && item.price < item.first_best ? money(item.first_best - item.price, cur, 0) : '—') : money(total.saved, cur, 0)}</Cell>}
          {shared ? <Cell label={tx('Target price')} text={one && item.target != null ? tx('for one unit') : tx('no target set')} tone={one && item.target != null && item.price != null && item.price <= item.target ? 'ok' : undefined}>{one ? unitMoney(item.target, cur) : '—'}</Cell>
            : sale ? <Cell label={tx('Left to the target')} text={total.target == null ? tx('no target set') : tx('Target {m}', { m: money(total.target, cur, 0) })} tone={total.target != null && total.best != null && total.best >= total.target ? 'ok' : undefined}>{total.target == null || total.best == null ? '—' : total.best >= total.target ? tx('Reached') : money(total.target - total.best, cur, 0)}</Cell>
            : b.engine === 'dutch' ? <Cell label={a.parent_id ? tx('Upper limit') : tx('Upper limit (budget)')} text={one ? (item.step ? tx('rises by {m}', { m: money(item.step, cur, 0) }) : '') : tx('{n} items together', { n: b.items.length })}>{money(b.items.every((i) => i.limit != null) ? b.items.reduce((t, i) => t + i.limit!, 0) : null, cur, 0)}</Cell>
            : <Cell label={tx('Left to the target')} text={total.target == null ? tx('no target set') : tx('Target {m}', { m: money(total.target, cur, 0) })} tone={total.target != null && !b.hidden && (clocked ? one && item.price != null && item.price <= total.target : total.best != null && total.best <= total.target) ? 'ok' : undefined}>{total.target == null || b.hidden ? '—' : (() => { const v = clocked ? (one ? item.price : total.priced === b.items.length ? total.best : null) : total.best; return v == null ? '—' : v <= total.target ? tx('Reached') : money(v - total.target, cur, 0); })()}</Cell>}
          <Cell label={clocked ? tx('Answers') : tx('Bids')} text={b.engine === 'english' ? (a.ext_count ? tx('Extended {n} of {m} times', { n: a.ext_count, m: a.ext_max }) : tx('Not extended yet')) : tx('{n} firms on the page', { n: inside.filter((f) => f.inside).length })}>{total.bids}</Cell>
        </section>)}

      {(b.phase === 'soon' || live) && <LevelCard b={b} rfq={rfq} firm={live ? picked : undefined} may={act} set={async (level) => { await go('level', { level }); }} />}
      {b.phase === 'soon' && <Waiting b={b} act={act} busy={busy} out={(v, note) => void go('out', { vendor: v, note })} back={(v) => void go('back', { vendor: v })} remind={async () => { setBusy(true); const r = await remindAuction(rfq, id); await pull(); setBusy(false); if (r.error) put.bad(r.error); else put.ok(r.said ?? ''); }} />}
      {!one && b.phase !== 'soon' && b.phase !== 'cancelled' && <Items b={b} at={at} picked={item.id} pick={setItem} colour={colour} />}

      {a.kind === 'package' && b.phase !== 'soon' && b.phase !== 'cancelled' && <Packages b={b} colour={colour} />}
      {b.phase !== 'soon' && b.bids.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_350px]">
          <section className="card min-w-0 px-4 pb-3 pt-3.5"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="min-w-0 truncate text-[15px]">{rises ? tx('The price rises') : sale ? tx('The prices rise') : a.kind === 'criteria' ? tx('The value of the offers') : b.engine === 'sealed' ? tx('The closed prices') : tx('The prices fall')}{!one && <span className="font-normal text-muted"> · {item.name}</span>}</h2><div className="seg"><button type="button" aria-pressed={!table} className={table ? '' : 'on'} onClick={() => setTable(false)}>{tx('Chart')}</button><button type="button" aria-pressed={table} className={table ? 'on' : ''} onClick={() => setTable(true)}>{tx('Table')}</button></div></div>
            {table ? <BidTable b={b} list={list} item={item.id} colour={colour} /> : <Race b={b} at={at} item={item} colour={colour} pick={(v) => setFirm(v)} picked={firm} />}</section>
          <Ranking b={b} item={item} colour={colour} pick={(v) => setFirm(firm === v ? null : v)} picked={firm} write={write}>{picked && <Actions key={picked.vendor + item.id} b={b} f={picked} item={item} rfq={rfq} act={act} busy={busy} go={go} done={async () => { await pull(); }} />}</Ranking>
        </div>)}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2"><div ref={talk} className="min-w-0 scroll-mt-4">
        <RfqTalk key={to ?? 'all'} rfq={rfq} vendor={to} start={[]} may={may.change} to={to ? names[to] ?? '—' : tx('all firms')} send={sayToFirm} firms={names} hint={to ? undefined : tx('Write an announcement to all firms')}
          head={<div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2 pt-3"><h2 className="text-[15px]">{tx('Announcements and messages')}</h2><select value={to ?? ''} onChange={(e) => setTo(e.target.value || null)} aria-label={tx('With whom')} className="input w-auto max-w-[210px]"><option value="">{tx('All firms')}</option>{b.firms.map((f) => <option key={f.vendor} value={f.vendor}>{f.name}</option>)}</select></div>} /></div>
        <Events list={events} colour={colour} /></div>

      {b.phase === 'ended' && !a.given_up_at && b.items.some((i) => i.winner) && may.change && <GiveUp b={b} rfq={rfq} may={may.giveUp} done={async (text) => { put.ok(text); await pull(); router.refresh(); }} bad={put.bad} />}
      {act && !over && <div className="flex flex-wrap gap-x-5 gap-y-2 text-muted"><button type="button" className="underline" onClick={() => setAsk('manager')}>{tx('Hand the auction to a colleague')}</button><button type="button" className="underline" onClick={() => setAsk('cancel')}>{tx('Cancel the auction')}</button></div>}
      {b.phase === 'soon' && <p className="text-[12px] text-muted">{planTexts(a, b.engine).join(' · ')}{lines.length > 1 ? ` · ${tx('{n} line items', { n: lines.length })}` : ''}</p>}
    </div>
  );
}

/** When it ends, and what a bid would do to that. */
function Ending({ b, at }: { b: AuctionBoard; at: number }) {
  const a = b.auction, s = useLeft(b.left ?? undefined, at, b.phase === 'live');
  return <>{b.engine === 'english' && a.ext_count < a.ext_max && s !== null && s <= a.ext_window_s ? tx('A bid now adds {t}', { t: span(a.ext_s) }) : a.random_s && a.ends_at ? (s !== null && s <= 0 ? tx('It ends by itself within {t} after {at}. Nobody knows the moment, you neither.', { t: span(a.random_s), at: fmtTime(a.ends_at) }) : tx('After {t} it ends at a moment nobody knows.', { t: fmtTime(a.ends_at) })) : a.ends_at ? tx('Ends at {t}', { t: fmtTime(a.ends_at) }) : ''}</>;
}

/** Why it is paused, longer, over: written down and read by the firms. */
function Reason({ what, busy, rfq, me, go, close }: { what: Exclude<Ask, null>; busy: boolean; rfq: string; me: string | null; go: (what: string, p: Record<string, unknown>, done?: string) => Promise<boolean>; close: () => void }) {
  const [note, setNote] = useState(''), [s, setS] = useState(600), [people, setPeople] = useState<{ id: string; name: string }[]>([]), [user, setUser] = useState(me ?? ''), box = useRef<HTMLInputElement>(null);
  useEffect(() => { box.current?.focus(); if (what === 'manager') void rpc<{ id: string; name: string }[]>('rfq_auction_people', { p_rfq: rfq }).then((r) => setPeople(r.data ?? [])); }, [what, rfq]);
  const title = { pause: tx('Why is it paused?'), longer: tx('How much longer, and why?'), end: tx('Why does it end before its time?'), cancel: tx('Why is it cancelled?'), manager: tx('Who takes over?') }[what], button = { pause: tx('Pause the auction'), longer: tx('Give more time'), end: tx('End it now'), cancel: tx('Cancel the auction'), manager: tx('Hand over') }[what];
  return (
    <form data-nodraft className="card flex flex-wrap items-center gap-2.5 px-4 py-3" onSubmit={(e) => { e.preventDefault(); void go(what, what === 'manager' ? { user } : { note, ...(what === 'longer' ? { seconds: s } : {}) }, what === 'manager' ? tx('The auction has a new manager.') : undefined); }}>
      <b className="basis-full font-medium sm:basis-auto">{title}</b>
      {what === 'manager' ? <select value={user} onChange={(e) => setUser(e.target.value)} className="input w-auto" aria-label={tx('Auction manager')}>{!people.some((p) => p.id === user) && <option value={user}>—</option>}{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select> : (
        <>{what === 'longer' && <select value={s} onChange={(e) => setS(Number(e.target.value))} className="input w-auto" aria-label={tx('More time')}>{MORE.map((x) => <option key={x} value={x}>{x === 86400 ? tx('{n} days', { n: 1 }) : span(x)}</option>)}</select>}
          <input ref={box} value={note} onChange={(e) => setNote(e.target.value)} required minLength={3} maxLength={500} placeholder={tx('Reason')} aria-label={tx('Reason')} className="input min-w-0 flex-1 basis-56" />{what !== 'cancel' && what !== 'end' && WHY.map((w) => <button key={w} type="button" className="chip" onClick={() => setNote(w)}>{w}</button>)}</>)}
      <button className={what === 'cancel' || what === 'end' ? 'btn-danger min-h-[40px]' : 'btn-gold min-h-[40px]'} disabled={busy}>{button}</button><button type="button" className="btn-ghost min-h-[40px]" onClick={close}>{tx('Close')}</button>
      {what !== 'manager' && <p className="basis-full text-[12px] text-muted">{what === 'end' ? tx('The prices of this moment decide, and the result is binding. The reason is recorded and the firms read it.') : what === 'cancel' ? tx('The RFQ goes on with the prices it had. The reason is recorded and the firms get it as a mail.') : tx('The reason is recorded and the firms read it.')}</p>}
    </form>);
}

function Race({ b, at, item, colour, pick, picked }: { b: AuctionBoard; at: number; item: BoardItem; colour: Map<string, string>; pick: (v: string) => void; picked: string | null }) {
  const a = b.auction, [tick, setTick] = useState(0), run = b.phase === 'live', from = Date.parse(a.starts_at!) / 1000, cur = a.currency;
  useEffect(() => { if (!run) return; const t = setInterval(() => setTick((n) => n + 1), 1000); return () => clearInterval(t); }, [run]);
  const since = run && tick >= 0 && at ? (performance.now() - at) / 1000 : 0, now = b.phase === 'ended' && a.ended_at ? Date.parse(a.ended_at) / 1000 : (a.paused_at ? Date.parse(a.paused_at) : Date.parse(b.now)) / 1000 + Math.max(0, Math.min(since, 10)), end = Math.max(a.ends_at ? Date.parse(a.ends_at) / 1000 : now, now), clocked = byClock(b.engine), shared = byQty(b.engine), show = (v: number) => (shared ? unitMoney(v, cur) : money(v, cur, 0));
  const refs = [...(b.auction.kind === 'rate' && item.start ? [{ name: tx('List price'), value: item.start }] : []), ...(item.target ? [{ name: tx('Target'), value: item.target }] : []), ...((b.engine === 'dutch' || b.engine === 'yankee') && item.limit ? [{ name: tx('Upper limit'), value: item.limit }] : []), ...(a.kind === 'sale' && item.start ? [{ name: tx('Lowest acceptable price'), value: item.start }] : []), ...(clocked && item.first_best && (!shared || item.need) ? [{ name: tx('Best first price'), value: shared ? item.first_best / item.need! : item.first_best }] : [])].filter((x, n, l) => !l.slice(0, n).some((y) => Math.abs(y.value - x.value) < x.value * 0.01)); // two lines on top of each other cannot be read
  const list = clocked ? [{ key: 'price', name: b.engine === 'dutch' || b.engine === 'yankee' ? tx('Price') : tx('Price of the round'), color: '#f05c1c', bold: true, points: clockLine(b, item) }] : raceLines(b, item.id, colour);
  // A Dutch or Japanese auction ends long before its latest possible end: the chart shows a little more than what has passed.
  const to = clocked ? Math.min(end, now + Math.max(a.interval_s * 3, (now - from) * 0.35)) : b.phase === 'ended' ? now : end;
  return (
    <><RaceChart height={Math.min(520, Math.max(320, list.length * 26))} from={from} to={to} now={now} money={show} refs={refs} band={b.engine === 'english' && b.phase !== 'ended' && a.ext_max > a.ext_count ? end - a.ext_window_s : null} lines={list} pick={clocked ? undefined : pick} picked={clocked ? null : picked} />
      {b.engine === 'english' && b.phase !== 'ended' && a.ext_max > a.ext_count && <p className="mt-1 flex items-center gap-1.5 text-[12px] text-muted"><i aria-hidden className="h-2.5 w-4 rounded-sm bg-warn/30" />{tx('A bid in this time adds {t}', { t: span(a.ext_s) })}</p>}
      {b.hidden && <p className="mt-1 text-[12px] text-muted">{tx('The chart shows the prices known so far. Closed ones come in when they are opened.')}</p>}</>);
}

/** What the manager can do for one firm: look at its screen, type a price for it, take it out. */
function Actions({ b, f, item, rfq, act, busy, go, done }: { b: AuctionBoard; f: AuctionFirm; item: BoardItem; rfq: string; act: boolean; busy: boolean; go: (what: string, p: Record<string, unknown>, done?: string) => Promise<boolean>; done: () => Promise<void> }) {
  const [view, setView] = useState<'bid' | 'out' | null>(null), [text, setText] = useState(''), [note, setNote] = useState(''), [say, setSay] = useState<{ ok: boolean; text: string } | null>(null), [sure, setSure] = useState(false), live = b.phase === 'live', clocked = byClock(b.engine), shared = byQty(b.engine), s = f.items?.[item.id], cur = f.currency ?? b.auction.currency, v = shared ? parseNumber(text) : parseMoney(text);
  async function bid() {
    const r = await rpc<BidAnswer>('rfq_bid_for', { p_item: item.id, p_vendor: f.vendor, p_amount: clocked ? null : v, p_units: null, p_note: note, p_sure: sure, p_saw: b.engine === 'dutch' ? Math.round((item.price! / (f.rate * f.weight)) * 100) / 100 : b.engine === 'yankee' ? Math.round((item.price! / (f.rate * f.weight)) * 1e4) / 1e4 : clocked ? item.k : null, p_terms: null, p_qty: shared ? v : null });
    if (r.bad || !r.data) return setSay({ ok: false, text: r.bad ?? '' });
    if (r.data.state === 'ask') { setSure(true); return setSay({ ok: false, text: tx('That is {p} below its last price. Press once more if it is right.', { p: `%${r.data.pct}` }) }); }
    setSay(r.data.state === 'ok' ? { ok: true, text: tx('The price is in, with your name and the reason.') } : { ok: false, text: refusal(r.data, cur) });
    if (r.data.state === 'ok') { setView(null); setText(''); setNote(''); setSure(false); await done(); }
  }
  return (
    <div className="space-y-2.5 border-t border-border/60 px-3.5 pb-3 pt-2.5">
      <div className="flex flex-wrap gap-2"><SeeScreen rfq={rfq} vendor={f.vendor} />
        {act && live && f.state === 'in' && <button type="button" className="btn-ghost text-[12px]" aria-expanded={view === 'bid'} onClick={() => { setView(view === 'bid' ? null : 'bid'); if (s && !text && !clocked && b.auction.kind !== 'sale') setText(decimalInput(ready(s.amount, b.auction.step_kind === 'pct' ? Number(b.auction.step) : 1))); }}>{tx('Enter a price for it')}</button>}
        {act && b.phase !== 'ended' && (f.state === 'in' ? <button type="button" className="btn-ghost text-[12px] text-danger" aria-expanded={view === 'out'} onClick={() => { setSay(null); setView(view === 'out' ? null : 'out'); }}><UserMinus size={14} aria-hidden />{tx('Take it out')}</button> : <button type="button" className="btn-ghost text-[12px]" disabled={busy} onClick={() => void go('back', { vendor: f.vendor })}><UserPlus size={14} aria-hidden />{tx('Let it in again')}</button>)}</div>
      {f.state === 'out' && f.out_note && <p className="text-[12px] text-muted">{f.out_note === 'no_rate' ? tx('There is no exchange rate for its currency.') : f.out_note === 'round' ? tx('It did not go on to the next round.') : f.out_note === 'technical' ? tx('Technically rejected') : f.out_note}</p>}
      {view === 'bid' && <form data-nodraft className="space-y-2" onSubmit={(e) => { e.preventDefault(); void bid(); }}>{(!clocked || shared) && <label className="flex items-center gap-2">{shared && tx('Qty')}<input inputMode="decimal" autoComplete="off" value={text} onChange={(e) => { setText(e.target.value); setSure(false); setSay(null); }} required aria-label={shared ? tx('Qty') : tx('Price')} className="input text-end tabular-nums" />{!shared && cur}</label>}<input value={note} onChange={(e) => setNote(e.target.value)} required minLength={3} maxLength={500} placeholder={tx('How did the firm tell you? For example: by phone')} aria-label={tx('Reason')} className="input" /><button className="btn-gold w-full" disabled={(!clocked || shared) && !(v! > 0)}>{clocked ? tx('Accept {m} for the firm', { m: shared ? unitMoney(item.price, b.auction.currency) : money(item.price, b.auction.currency) }) : sure ? tx('Yes, it is right') : tx('Enter it for the firm')}</button></form>}
      {view === 'out' && <form data-nodraft className="space-y-2" onSubmit={(e) => { e.preventDefault(); void go('out', { vendor: f.vendor, note }).then((y) => { if (y) { setView(null); setNote(''); } }); }}><input value={note} onChange={(e) => setNote(e.target.value)} required minLength={3} maxLength={500} placeholder={tx('Reason, the firm reads it')} aria-label={tx('Reason')} className="input" /><button className="btn-danger w-full" disabled={busy}>{tx('Take {name} out of the auction', { name: f.name })}</button></form>}
      {say && <p role={say.ok ? 'status' : 'alert'} className={`text-[12px] ${say.ok ? 'text-ok' : 'text-danger'}`}>{say.text}</p>}
    </div>);
}

/** Before the start: who has accepted the rules. */
function Waiting({ b, act, busy, remind, out, back }: { b: AuctionBoard; act: boolean; busy: boolean; remind: () => Promise<void>; out: (v: string, note: string) => void; back: (v: string) => void }) {
  const open = b.firms.filter((f) => f.state === 'in' && !f.accepted_at), told = Math.max(Date.parse(b.auction.approved_at ?? '') || 0, Date.parse(b.auction.reminded_at ?? '') || 0), wait = told > Date.parse(b.now) - 36e5, no = new Map(b.log.filter((g) => g.what === 'declined').map((g) => [g.vendor, g.at]));
  return (
    <section className="card overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2.5 pt-3"><h2 className="text-[15px]">{tx('Firms in the auction ({n})', { n: b.firms.filter((f) => f.state === 'in').length })}</h2>{act && open.length > 0 && <span className="flex flex-wrap items-center gap-x-3 gap-y-1">{wait && <span className="text-[12px] text-muted">{tx('The firms were told less than an hour ago')}</span>}<button type="button" className="btn-ghost" disabled={busy || wait} onClick={() => void remind()}><Bell size={15} aria-hidden />{tx('Remind those who have not accepted ({n})', { n: open.length })}</button></span>}</div>
      <ul className="divide-y divide-border/60 border-t border-border/60">{b.firms.map((f) => { const sum = f.first && Object.keys(f.first).length === b.items.length ? Object.values(f.first).reduce((t, x) => t + x, 0) : null; return (
        <li key={f.vendor} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_170px_240px_auto]"><b className="min-w-0 truncate font-medium">{f.name}</b><span className="text-end tabular-nums">{sum != null ? money(sum, f.currency, 0) : <span className="text-muted">{tx('no quote')}</span>}</span>
          <span className={`max-sm:col-span-2 ${f.state === 'out' ? 'text-danger' : f.accepted_at ? 'text-ok' : 'text-muted'}`}>{f.state === 'out' ? (no.has(f.vendor) ? tx('Does not take part') : tx('Out')) : f.accepted_at ? tx('Accepted on {when}', { when: `${fmtDay(f.accepted_at)} ${fmtTime(f.accepted_at)}` }) : f.people ? tx('Has not accepted the rules yet') : tx('Nobody can sign in for this firm yet')}</span>
          {act && <span className="text-end max-sm:col-span-2 max-sm:text-start">{f.state === 'in' ? <button type="button" className="text-[12px] text-muted underline" disabled={busy} onClick={() => out(f.vendor, tx('Taken out before the start'))}>{tx('Take it out')}</button> : <button type="button" className="text-[12px] underline" disabled={busy} onClick={() => back(f.vendor)}>{tx('Let it in again')}</button>}</span>}</li>); })}</ul></section>);
}

/** Closed rounds: who goes on and for how long. Two envelopes: the technical result, then the prices are opened. */
function Between({ b, busy, act, go, base }: { b: AuctionBoard; busy: boolean; act: boolean; go: (what: string, p: Record<string, unknown>, done?: string) => Promise<boolean>; base: string }) {
  const a = b.auction, two = a.kind === 'two_envelope', inside = b.firms.filter((f) => f.state === 'in'), [keep, setKeep] = useState<string[]>(inside.map((f) => f.vendor)), [s, setS] = useState(a.duration_s), [note, setNote] = useState(''), more = !two && a.round < a.rounds, waits = inside.filter((f) => f.gave && !f.tech), one = b.items.length === 1;
  const sum = (f: AuctionFirm) => { const l = b.items.map((i) => f.items?.[i.id]?.score); return l.every((x) => x != null) ? l.reduce((t, x) => t! + x!, 0)! : null; };
  return (
    <section className="card overflow-hidden"><div className="ink bg-side px-5 py-4 text-ink"><h2 className="text-[18px]">{two ? tx('The closed prices are in') : tx('Round {n} is over', { n: a.round })}</h2><p className="text-muted">{two ? tx('Finish the technical evaluation first. Then the prices of the firms that passed are opened, and the lowest one wins.') : more ? tx('{n} rounds are left. Choose who goes on, or end the auction with these prices.', { n: a.rounds - a.round }) : ''}</p></div>
      <ul className="divide-y divide-border/60">{[...inside].sort((x, y) => (sum(x) ?? Infinity) - (sum(y) ?? Infinity)).map((f) => <li key={f.vendor} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5"><label className="flex min-w-0 flex-1 basis-48 items-center gap-2.5">{more && act && <input type="checkbox" checked={keep.includes(f.vendor)} onChange={(e) => setKeep(e.target.checked ? [...keep, f.vendor] : keep.filter((x) => x !== f.vendor))} />}<span className="truncate font-medium">{f.name}</span></label>{two ? <><span className="text-muted">{f.gave ? tx('Price is in') : tx('No new price')}</span><Tech v={f.tech} /></> : <span className="tabular-nums">{one && f.items?.[b.items[0].id] ? `${f.items[b.items[0].id].place}. · ` : ''}<b className="font-semibold">{money(sum(f), a.currency)}</b></span>}</li>)}</ul>
      {act && (two ? <div className="flex flex-wrap items-center gap-3 border-t border-border/60 px-4 py-3">{waits.length > 0 ? <><p className="min-w-0 flex-1 basis-60 text-warn">{tx('{n} firms wait for their technical result.', { n: waits.length })}</p><Link href={base.replace('sekme=ihale', 'sekme=teknik')} className="btn-gold min-h-[44px]">{tx('To the technical evaluation')}</Link></> : <button className="btn-gold min-h-[44px]" disabled={busy} onClick={() => void go('open', {})}>{tx('Open the prices')}</button>}</div> : (
        <form data-nodraft className="flex flex-wrap items-center gap-2.5 border-t border-border/60 px-4 py-3" onSubmit={(e) => { e.preventDefault(); void go('end', { note }); }}>
          {more && <><button type="button" className="btn-gold min-h-[44px]" disabled={busy || !keep.length} onClick={() => void go('next_round', { seconds: s, keep }, tx('The next round has started.'))}><Play size={15} aria-hidden />{tx('Start round {n} with {m} firms', { n: a.round + 1, m: keep.length })}</button><label className="flex items-center gap-2 text-muted">{tx('Length')}<select value={s} onChange={(e) => setS(Number(e.target.value))} className="input w-auto">{[...new Set([a.duration_s, 900, 1800, 3600, 4 * 3600, 86400, 2 * 86400])].sort((x, y) => x - y).map((x) => <option key={x} value={x}>{x >= 86400 && x % 86400 === 0 ? tx('{n} days', { n: x / 86400 }) : span(x)}</option>)}</select></label></>}
          <span className="ms-auto flex min-w-0 flex-wrap gap-2 max-sm:w-full"><input value={note} onChange={(e) => setNote(e.target.value)} required minLength={3} maxLength={500} placeholder={tx('Why do you end it here?')} aria-label={tx('Reason')} className="input min-w-0 flex-1 basis-48" /><button className="btn-ghost min-h-[40px]" disabled={busy}>{tx('End with these prices')}</button></span></form>))}
    </section>);
}

/** The result binds. Giving it up needs a reason and the approval of somebody who may. */
function GiveUp({ b, rfq, may, done, bad }: { b: AuctionBoard; rfq: string; may: boolean; done: (text: string) => Promise<void>; bad: (text: string) => void }) {
  const a = b.auction, [note, setNote] = useState(''), [busy, setBusy] = useState(false), asked = !!a.give_up_asked_at;
  async function go(yes: boolean | null, text: string) { setBusy(true); const r = await giveUpAuction(rfq, a.id, note.trim(), yes); setBusy(false); if (r.error) bad(r.error); else { setNote(''); await done([text, r.said].filter(Boolean).join(' ')); } }
  const box: ReactNode = <input value={note} onChange={(e) => setNote(e.target.value)} minLength={10} maxLength={1000} placeholder={tx('Reason, at least 10 letters')} aria-label={tx('Reason')} className="input min-w-0 flex-1 basis-64" />;
  if (asked) return (
    <section className="card border-s-4 border-warn px-4 py-3"><b className="font-medium">{tx('Giving up the result waits for an approval')}</b><p className="text-muted">{a.give_up_note}</p>{may && <div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" className="btn-danger" disabled={busy} onClick={() => void go(true, tx('The result was given up. The RFQ goes on without this auction.'))}>{tx('Approve, give it up')}</button>{box}<button type="button" className="btn-ghost" disabled={busy} onClick={() => void go(false, tx('The result stands'))}>{tx('The result stands')}</button></div>}</section>);
  return (
    <details className="card px-4 py-3"><summary className="cursor-pointer text-muted">{tx('The result cannot be kept?')}</summary><form data-nodraft className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void go(null, may ? tx('The result was given up. The RFQ goes on without this auction.') : tx('Your request is with the purchasing manager.')); }}>{box}<button className="btn-danger" disabled={busy || note.trim().length < 10}>{may ? tx('Give up the result') : tx('Ask to give up the result')}</button><p className="basis-full text-[12px] text-muted">{tx('The winner has given a binding price, so this is the exception. The reason is recorded and the winner sees that the result no longer stands.')}</p></form></details>);
}
