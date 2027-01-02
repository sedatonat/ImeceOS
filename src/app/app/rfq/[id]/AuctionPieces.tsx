'use client';
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ExternalLink, Eye, Flag, MessageSquare, Trophy } from 'lucide-react';
import { Pill } from '@/components/ui';
import { Left } from '@/components/TimeLeft';
import { kindOf, levelName, LEVELS, standing, type Live } from '@/lib/auction';
import { leader, order, sums, type AuctionBoard, type AuctionFirm, type BoardItem, type Happened, type Move } from '@/lib/auction-board';
import { ago, fmtDateTimeS, fmtTime } from '@/lib/format';
import { createClient } from '@/lib/supabase/client';
import { lower, money } from '@/lib/supplier';
import { tx } from '@/lib/tx';
import { awardAuction } from '../auction-actions';

const pad = (n: number) => String(n).padStart(2, '0');
/** The time of day with its seconds: in the last minute they decide. */
export const secondsOf = (v: string) => `${fmtTime(v)}:${pad(new Date(v).getSeconds())}`;
export const Dot = ({ color }: { color?: string }) => <i aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color }} />;
export const Cell = ({ label, children, text, tone }: { label: ReactNode; children: ReactNode; text?: ReactNode; tone?: 'ok' | 'hot' }) => (
  <div className="grid min-w-0 content-start gap-0.5 px-4 text-[12px] odd:border-0 max-md:[&:nth-child(even)]:border-s md:px-5 md:[&:not(:first-child)]:border-s border-white/20"><span className="text-muted">{label}</span><b className={`truncate text-[21px] font-semibold leading-tight tracking-[-0.035em] tabular-nums md:text-[25px] ${tone === 'ok' ? 'text-[#8fdbab]' : tone === 'hot' ? 'text-[#ffb39a]' : ''}`}>{children}</b><span className="truncate text-muted">{text}</span></div>);

/** What the firms see, changeable at any moment, and beside it what one firm reads right now. */
export function LevelCard({ b, rfq, firm, may, set }: { b: AuctionBoard; rfq: string; firm?: AuctionFirm; may: boolean; set: (level: number) => Promise<void> }) {
  const k = kindOf(b.auction.kind), level = b.auction.level, [seen, setSeen] = useState<Live | null>(null), [busy, setBusy] = useState<number | null>(null), vendor = firm?.vendor, last = b.bids[b.bids.length - 1]?.id ?? 0, beat = b.items.map((i) => i.k ?? 0).join(), jp = b.engine === 'japanese';
  useEffect(() => { let off = false; if (vendor) void createClient().rpc('sp_auction', { p_rfq: rfq, p_as: vendor }).then(({ data }) => { if (!off) setSeen(data as Live | null); }); else setSeen(null); return () => { off = true; }; }, [vendor, rfq, level, last, beat, b.phase, b.auction.round]);
  const many = (seen?.items.length ?? 0) > 1, s = seen && seen.items.length === 1 && b.engine !== 'dutch' && !jp ? standing(seen, seen.items[0]) : null, ahead = seen?.items.filter((i) => i.lead).length ?? 0;
  const reads = !seen ? null : s ? [s.num ? tx('It is number {n}', { n: seen.items[0].place! }) : s.big, s.text] : many && (jp || b.engine === 'dutch') ? [tx('The prices of {n} items', { n: seen.items.filter((i) => !i.over).length }), ''] : many ? [seen.items.some((i) => i.lead != null) ? tx('Ahead in {n} of {m}', { n: ahead, m: seen.items.length }) : tx('Only its own prices'), ''] : [money(seen.items[0]?.price, seen.currency), jp && seen.items[0]?.inside ? tx('{n} firms are in', { n: seen.items[0].inside }) : ''];
  return (
    <section className="card flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
      <div><h2 className="flex items-center gap-2 text-[15px]"><Eye size={16} aria-hidden />{tx('What a firm sees')}</h2><span className="text-[12px] text-muted">{k.levels.length < 2 ? tx('Set by the kind of auction') : may ? tx('You can change it at any moment') : tx('The auction manager can change it at any moment')}</span></div>
      {k.levels.length > 1 && <div className="seg" role="group" aria-label={tx('What a firm sees')}>{k.levels.map((n) => <button key={n} type="button" disabled={!may || busy !== null} aria-pressed={level === n} title={jp ? undefined : LEVELS[n][0]} className={`justify-center !px-2.5 tabular-nums ${level === n ? 'on' : ''} ${busy === n ? 'opacity-60' : ''}`} onClick={async () => { if (n === level) return; setBusy(n); await set(n); setBusy(null); }}>{jp ? (n ? tx('Number of firms') : tx('Price')) : n}</button>)}</div>}
      <div className="min-w-0 flex-1 basis-52"><b className="font-medium">{levelName(b.auction.kind, level)}</b><span className="block text-muted">{jp || b.engine === 'dutch' ? tx('The price comes by itself, so places do not exist.') : b.auction.kind === 'traffic_light' ? tx('Green: ahead. Yellow: close. Red: far away.') : LEVELS[level][1]}</span></div>
      {firm && reads && <div className="pressed min-w-[220px] rounded-lg bg-surface-2 px-3.5 py-2 max-sm:w-full"><span className="block text-[12px] text-muted">{tx('{name} sees this now', { name: firm.name })}</span><b className="text-[15px] font-semibold">{reads[0]}</b> <span className="text-[12px] text-muted">{reads[1]}</span></div>}
    </section>);
}

/** The firms in their order for one item. A press shows what the firm sees and what can be done for it. */
export function Ranking({ b, item, colour, pick, picked, write, children }: { b: AuctionBoard; item: BoardItem; colour: Map<string, string>; pick: (v: string) => void; picked: string | null; write: (v: string) => void; children?: ReactNode }) {
  const clocked = b.engine === 'dutch' || b.engine === 'japanese', first = new Map(b.bids.filter((x) => x.item === item.id && x.by === 'start' && x.score != null).map((x) => [x.vendor, x.score!])), now = Date.parse(b.now), many = b.items.length > 1, long = b.firms.length > 9;
  return ( // a long list is as high as the chart beside it and scrolls
    <div className={long ? 'min-w-0 lg:relative lg:self-stretch' : 'min-w-0'}><section className={`card overflow-hidden ${long ? 'lg:absolute lg:inset-0 lg:flex lg:flex-col' : ''}`}><div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pb-2 pt-3.5"><h2 className="min-w-0 truncate text-[15px]">{clocked ? tx('Firms') : tx('Order of the firms')}{many && <span className="font-normal text-muted"> · {item.name}</span>}</h2><span className="text-[12px] text-muted">{tx('Press a firm to see its screen')}</span></div>
      <ul className={`divide-y divide-border/60 border-t border-border/60 ${long ? 'lg:min-h-0 lg:flex-1 lg:overflow-y-auto' : ''}`}>{order(b, item.id).map((f) => {
        const s = f.items?.[item.id], own = f.currency && f.currency !== b.auction.currency, from = first.get(f.vendor), won = item.winner === f.vendor, inRound = b.engine === 'japanese' && !!s && s.stage >= (item.k ?? 1) - 1 && !f.left_at;
        const word = f.state === 'out' ? tx('Out') : b.hidden && f.gave != null ? (f.gave ? tx('Price is in') : tx('No new price yet')) : clocked ? (won ? tx('Winner') : b.engine === 'dutch' ? '' : s && s.stage >= 1 ? (inRound && b.phase !== 'ended' ? tx('Still in') : tx('Out at {m}', { m: money(s.score, b.auction.currency, 0) })) : '') : '';
        return (
          <li key={f.vendor} className={picked === f.vendor ? 'bg-surface-2/70' : ''}>
            <div className="flex items-center"><button type="button" aria-pressed={picked === f.vendor} onClick={() => pick(f.vendor)} className="flex min-w-0 flex-1 items-center gap-2.5 py-2.5 ps-3.5 text-start">
              {!clocked && <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-md text-[12px] font-semibold ${f.state === 'in' && s?.place === 1 && !b.hidden ? 'ink bg-side text-ink' : 'bg-surface-2'}`}>{f.state === 'in' ? s?.place ?? '–' : '×'}</span>}<Dot color={colour.get(f.vendor)} />
              <span className="min-w-0 flex-1"><b className="block truncate font-medium">{f.name}</b><span className="flex items-center gap-1.5 text-[12px] text-muted"><i aria-hidden title={f.inside ? tx('On the page now') : undefined} className={`h-2 w-2 shrink-0 rounded-full ${f.inside ? 'bg-ok' : 'bg-border'}`} /><span className="truncate" suppressHydrationWarning>{f.inside ? '' : `${tx('Not on the page')}${s && s.by !== 'start' ? ' · ' : ''}`}{s && s.by !== 'start' ? ago(new Date(Date.now() - Math.max(0, now - Date.parse(s.at))).toISOString()) : f.inside ? tx('On the page now') : ''}</span></span></span>
              <span className="shrink-0 text-end tabular-nums">{s && !clocked ? <><b className="block font-semibold">{money(s.score, b.auction.currency, 0)}</b><span className="block text-[12px] text-muted">{own ? money(s.amount, f.currency, 0) : from && s.score < from ? tx('{p} lower', { p: lower(from, s.score) }) : ''}</span></> : null}{word && <span className={`block text-[12px] ${f.state === 'out' ? 'text-danger' : won || f.gave || word === tx('Still in') ? 'text-ok' : 'text-muted'}`}>{word}</span>}</span></button>
              <button type="button" aria-label={tx('Write to {name}', { name: f.name })} onClick={() => write(f.vendor)} className="mx-1.5 rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-ink"><MessageSquare size={16} aria-hidden /></button></div>
            {picked === f.vendor && children}</li>); })}</ul></section></div>);
}

/** All items of an auction line by line: where each stands. */
export function Items({ b, at, picked, pick, colour }: { b: AuctionBoard; at: number; picked: string; pick: (id: string) => void; colour: Map<string, string> }) {
  const cur = b.auction.currency, clocked = b.engine === 'dutch' || b.engine === 'japanese', done = b.phase === 'ended', name = new Map(b.firms.map((f) => [f.vendor, f.name]));
  return (
    <section className="card overflow-hidden"><div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pb-2 pt-3.5"><h2 className="text-[15px]">{b.auction.scope === 'lot' ? tx('Lots') : tx('Items')}</h2><span className="text-[12px] text-muted">{tx('Press a line to see its firms and its chart')}</span></div>
      <div className="max-h-[420px] overflow-auto"><table className="tbl min-w-[620px]"><thead><tr><th>{b.auction.scope === 'lot' ? tx('Lot') : tx('Item')}</th><th>{tx('Firm')}</th><th className="text-end">{clocked ? tx('The price now') : tx('Best price')}</th><th className="text-end">{tx('Lower than the first')}</th><th className="text-end">{tx('Target')}</th>{clocked && !done && <th className="text-end">{tx('Time left')}</th>}</tr></thead>
        <tbody>{b.items.map((i) => { const s = sums(b, [i]), v = i.winner ?? (clocked ? undefined : leader(b, i.id)?.vendor), price = clocked && i.win_score == null ? i.price : s.best; return (
          <tr key={i.id} onClick={() => pick(i.id)} className={`cursor-pointer ${picked === i.id ? 'bg-surface-2' : ''}`}><td><button type="button" aria-pressed={picked === i.id} className="text-start font-medium">{i.name}</button></td><td>{v ? <span className="inline-flex items-center gap-1.5"><Dot color={colour.get(v)} />{name.get(v)}</span> : <span className="text-muted">{clocked && i.over ? tx('Nobody') : '—'}</span>}</td><td className={`text-end tabular-nums ${clocked && i.over && !i.winner ? 'text-muted' : 'font-semibold'}`}>{money(price, cur)}</td><td className="text-end tabular-nums text-muted">{s.first && s.best && s.best < s.first ? lower(s.first, s.best) : '—'}</td>
            <td className="text-end tabular-nums">{i.target == null ? <span className="text-muted">—</span> : <span className={price != null && price <= i.target ? 'text-ok' : ''}>{money(i.target, cur)}</span>}</td>{clocked && !done && <td className="text-end tabular-nums">{i.over ? tx('Decided') : <Left left={i.next_in} at={at} run={b.phase === 'live'} className="!text-ink" />}</td>}</tr>); })}</tbody></table></div></section>);
}

/** Every bid of an item, newest first: the same as the chart in figures. */
export function BidTable({ b, list, item, colour, full }: { b: AuctionBoard; list: Move[]; item: string; colour: Map<string, string>; /** on paper: every row, oldest first */ full?: boolean }) {
  const name = new Map(b.firms.map((f) => [f.vendor, f.name])), own = list.filter((x) => x.item === item), rows = full ? own : own.reverse(), gone = new Map(b.strikes.map((s) => [s.bid, s.accepted])), closed = b.engine === 'sealed';
  return (
    <div className={full ? 'overflow-x-auto print:overflow-visible' : 'max-h-[330px] overflow-auto'}><table className="tbl"><thead><tr><th>{tx('Time')}</th><th>{tx('Firm')}</th>{closed && <th className="text-end">{tx('Round')}</th>}<th className="text-end">{tx('Price')}</th><th className="text-end">{tx('Lower by')}</th><th className="text-end">{tx('Rank')}</th></tr></thead>
      <tbody>{rows.map((x) => <tr key={x.id}><td className="tabular-nums" suppressHydrationWarning>{x.by === 'start' ? 'RFQ' : secondsOf(x.at)}</td><td><span className="inline-flex items-center gap-1.5"><Dot color={colour.get(x.vendor)} />{name.get(x.vendor)}</span>{x.by === 'buyer' && <span className="block text-[12px] text-muted">{tx('entered by the buyer')}{x.note ? `: ${x.note}` : ''}</span>}{x.by === 'auto' && <span className="block text-[12px] text-muted">{tx('by the system')}</span>}</td>{closed && <td className="text-end tabular-nums">{x.by === 'start' ? '—' : x.stage}</td>}
        <td className={`text-end font-semibold tabular-nums ${gone.get(x.id) ? 'line-through opacity-60' : ''}`}>{x.score == null ? tx('Closed') : money(x.score, b.auction.currency)}</td><td className="text-end tabular-nums text-muted">{x.before && x.score && x.score < x.before ? lower(x.before, x.score) : '—'}</td><td className="text-end tabular-nums">{x.place ?? '—'}</td></tr>)}{!rows.length && <tr><td colSpan={6} className="text-muted">{tx('No price yet')}</td></tr>}</tbody></table></div>);
}

export const Events = ({ list, colour }: { list: Happened[]; colour: Map<string, string> }) => (
  <section className="card flex flex-col overflow-hidden"><div className="flex items-baseline justify-between gap-2 px-4 pb-2 pt-3.5"><h2 className="text-[15px]">{tx('Events')}</h2><span className="text-[12px] text-muted">{tx('Recorded to the second')}</span></div>
    <ul className="max-h-[360px] flex-1 divide-y divide-border/60 overflow-y-auto border-t border-border/60">{list.slice(0, 400).map((x) => <li key={x.key} className="flex gap-3 px-4 py-1.5"><span className="w-[58px] shrink-0 tabular-nums text-muted" suppressHydrationWarning title={fmtDateTimeS(x.at)}>{secondsOf(x.at)}</span><span className={`flex min-w-0 gap-1.5 ${x.tone === 'warn' ? 'font-medium text-warn' : x.tone === 'bid' ? '' : 'text-muted'}`}>{x.tone === 'bid' && <span className="flex h-5 items-center"><Dot color={colour.get(x.vendor ?? '')} /></span>}<span className="min-w-0 break-words">{x.text}</span></span></li>)}</ul></section>);

/** The end in one black card: who won, at what price, and the one step that follows. */
export function Result({ b, rfq, award, base, children }: { b: AuctionBoard; rfq: string; /** may write the award */ award: boolean; base: string; children?: ReactNode }) {
  const a = b.auction, cur = a.currency, won = b.items.filter((i) => i.winner), s = sums(b, won), name = new Map(b.firms.map((f) => [f.vendor, f.name])), winners = [...new Set(won.map((i) => i.winner!))], one = b.items.length === 1, off = a.status === 'cancelled', given = !!a.given_up_at, Icon = won.length && !off && !given ? Trophy : Flag;
  const title = off ? tx('The auction was cancelled') : given ? tx('The result was given up') : !won.length ? tx('The auction ended without a price') : one ? tx('Winner: {name}, {m}', { name: name.get(won[0].winner!) ?? '—', m: money(s.best, cur) }) : winners.length === 1 ? tx('{name} won all {n} prices, {m} in total', { name: name.get(winners[0]) ?? '—', n: won.length, m: money(s.best, cur) }) : tx('{n} firms won, {m} in total', { n: winners.length, m: money(s.best, cur) });
  const text = off ? a.end_note : given ? a.give_up_note : !won.length ? tx('The RFQ goes on as before; the quotes did not change.') : [s.first && s.best != null && s.best < s.first ? tx('{p} below the best first price ({m} less).', { p: lower(s.first, s.best), m: money(s.saved, cur) }) : '', tx('The result is binding. The last prices are in the bid tabulation as round {n}.', { n: a.result_round ?? 0 })].filter(Boolean).join(' ');
  return (
    <section className="card ink flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4"><Icon size={32} aria-hidden className="shrink-0" /><div className="min-w-0 flex-1 basis-64"><h2 className="text-[20px]">{title}</h2>{text && <p className="text-muted">{text}</p>}{a.status === 'ended' && a.end_note && <p className="text-muted">{tx('Ended early:')} {a.end_note}</p>}
      {!one && !off && winners.length > 1 && <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">{winners.map((v) => { const own = won.filter((i) => i.winner === v); return <li key={v}><b className="font-medium">{name.get(v)}</b> <span className="text-muted">{tx('{n} prices', { n: own.length })} · {money(own.reduce((t, i) => t + (i.win_score ?? 0), 0), cur)}</span></li>; })}</ul>}</div>
      <div className="flex flex-wrap gap-2.5"><Link href={base.replace('?sekme=ihale', `/report?ihale=${a.id}`)} className="btn-ghost min-h-[46px]">{tx('Auction report')}</Link>{children}{won.length > 0 && a.status === 'ended' && !given && (award && b.rfq.status === 'open' ? <form action={awardAuction}><input type="hidden" name="rfq_id" value={rfq} /><button className="btn-gold min-h-[46px]">{tx('Write the award from this result')}</button></form> : <Link href={base.replace('sekme=ihale', 'sekme=odul')} className="btn-ghost min-h-[46px]">{tx('Go to the award')}</Link>)}</div></section>);
}

export const SeeScreen = ({ rfq, vendor }: { rfq: string; vendor: string }) => <Link href={`/supplier/rfq/${rfq}?as=${vendor}&view=auction`} target="_blank" className="btn-ghost text-[12px]"><ExternalLink size={14} aria-hidden />{tx('Open its screen')}</Link>;
export const Tech = ({ v }: { v?: string }) => <Pill tone={v === 'accepted' ? 'ok' : v === 'conditional' ? 'warn' : v === 'rejected' ? 'danger' : 'muted'} dot={false}>{v === 'accepted' ? tx('Technically accepted') : v === 'conditional' ? tx('Accepted with conditions') : v === 'rejected' ? tx('Technically rejected') : tx('Not evaluated yet')}</Pill>;
