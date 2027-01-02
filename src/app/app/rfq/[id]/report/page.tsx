import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { byClock, byQty, engineOf, kindOf } from '@/lib/auction';
import { clockLine, colours, firmSums, happened, lines as raceLines, moves, planTexts, steppedIn, sums, winnersOf, type AuctionBoard } from '@/lib/auction-board';
import { fmtDateTime, fmtDateTimeS, fmtNum } from '@/lib/format';
import { requireActive, displayName } from '@/lib/session';
import { lower, money, unitMoney, type Said } from '@/lib/supplier';
import { tx } from '@/lib/tx';
import RaceChart from '@/components/RaceChart';
import SampleMark from '@/components/SampleMark';
import PrintButton from '../../../reports/vendor-suggest/PrintButton';
import { OUTCOME, REASON } from '../AwardDecisions';
import { BidTable, Packages } from '../AuctionPieces';

const H = ({ children }: { children: ReactNode }) => <h2 className="mb-2 mt-7 break-after-avoid border-b border-border pb-1 text-[16px] font-semibold">{children}</h2>;

/** The report of an auction on one sheet: who took part, how the prices moved, what was gained, where somebody stepped in, what was written and what was decided. */
export default async function AuctionReport(props: { params: Promise<{ id: string }>; searchParams: Promise<{ ihale?: string }> }) {
  const [{ id }, { ihale }] = await Promise.all([props.params, props.searchParams]), { supabase } = await requireActive();
  const { data: row } = await supabase.from('rfq_auctions').select('id, created_at, approved_by, approved_at, rfq(title, number, projects(job_no, name))').eq('rfq_id', id).in('status', ['ended', 'cancelled']).order('no', { ascending: false }).match(ihale ? { id: ihale } : {}).limit(1).maybeSingle();
  if (!row) notFound();
  const [{ data }, { data: talk }, { data: decisions }, { data: orders }, { data: boss }] = await Promise.all([supabase.rpc('rfq_auction_board', { p_id: row.id }), supabase.rpc('rfq_talk', { p_rfq: id }), supabase.from('rfq_award_decisions').select('vendor_id, outcome, reason_code, reason_text, decided_at').eq('rfq_id', id).order('vendor_id'),
    supabase.from('po').select('id, number, vendor_id').eq('rfq_id', id).not('status', 'in', '(cancelled,declined)').order('number'), supabase.from('profiles').select('first_name, last_name, email').eq('id', row.approved_by ?? id).maybeSingle()]);
  const b = data as AuctionBoard | null, rfq = row.rfq as unknown as { title: string; number: string; projects: { job_no: string; name: string } | null };
  if (!b) return <p className="p-8 text-muted">{tx('The auction shows the prices of the firms. You do not have the right to see prices.')}</p>;
  const a = b.auction, cur = a.currency, k = kindOf(a.kind), engine = engineOf(a.kind), clocked = byClock(engine), shared = byQty(engine), sale = a.kind === 'sale', list = moves(b), events = happened(b, list), hands = steppedIn(events), firms = firmSums(b), all = sums(b, b.items), colour = colours(b), name = new Map(b.firms.map((f) => [f.vendor, f.name])), m = (v: number | null | undefined) => money(v, cur);
  const won = b.items.filter((i) => i.winner), total = sums(b, won), end = a.ended_at ?? a.ends_at ?? b.now, said = ((talk as { talk: Said[] } | null)?.talk ?? []).filter((x) => x.at >= row.created_at && x.at <= end), joined = b.firms.filter((f) => f.accepted_at).length, gave = firms.filter((f) => f.bids).length, start = Date.parse(a.starts_at ?? row.created_at) / 1000, stop = Date.parse(end) / 1000;
  const facts: [string, ReactNode][] = [[tx('Auction type'), k.name], [tx('Start'), fmtDateTimeS(a.starts_at)], [tx('End'), fmtDateTimeS(a.ended_at)], [tx('Auction manager'), b.manager], [tx('Allowed by'), boss ? `${displayName(boss)}, ${fmtDateTime(row.approved_at)}` : null],
    [tx('Winner'), won.length ? [...new Set(won.flatMap(winnersOf))].map((v) => name.get(v)).join(', ') : tx('Nobody')], [tx('Result'), a.status === 'cancelled' ? tx('Cancelled') : a.given_up_at ? tx('Result given up') : m(total.best)], [tx('Best first price'), m(total.first)], [tx('Gain'), total.first && total.best != null && total.saved ? (sale ? m(total.saved) : `${m(total.saved)} (${lower(total.first, total.best)})`) : '—'], [tx('Target'), all.target == null ? null : m(all.target)]];
  return (
    <div className="mx-auto max-w-[1000px] p-4 text-[13px] sm:p-8 print:max-w-none print:p-0">
      <div className="mb-6 flex flex-wrap gap-2 print:hidden"><Link href={`/app/rfq/${id}?sekme=ihale&ihale=${a.id}`} className="btn-ghost">← {tx('Back to the auction')}</Link><PrintButton label={tx('Print or save as PDF')} /><a href={`/app/rfq/${id}/report/excel?ihale=${a.id}`} className="btn-ghost">{tx('All prices as Excel')}</a></div>
      <p className="text-muted">{[rfq.projects && `${rfq.projects.job_no} · ${rfq.projects.name}`, rfq.number].filter(Boolean).join(' · ')}</p>
      <h1 className="mt-1 text-[24px] font-semibold leading-tight">{tx('Auction report: {title}', { title: rfq.title })}</h1><p className="mt-1 flex flex-wrap items-center gap-2"><span className="code">{a.number}</span>{b.firms.some((f) => f.sample) && <><SampleMark /><span className="text-muted">{tx('The figures of these firms are made up.')}</span></>}</p>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 md:grid-cols-5">{facts.filter(([, v]) => v).map(([t, v]) => <div key={t}><dt className="text-[12px] text-muted">{t}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
      {(a.end_note || a.give_up_note) && <p className="mt-3">{[a.end_note && `${a.status === 'cancelled' ? tx('Cancelled') : tx('Ended early:')} ${a.end_note}`, a.given_up_at && a.give_up_note && `${tx('Result given up')}: ${a.give_up_note}`].filter(Boolean).join(' · ')}</p>}

      <H>{tx('Who took part')}</H>
      <p className="mb-2">{tx('{n} firms were invited, {a} accepted the rules, {g} gave a new price.', { n: b.firms.length, a: joined, g: gave })}</p>
      <div className="overflow-x-auto print:overflow-visible"><table className="tbl w-full"><thead><tr><th>{tx('Firm')}</th><th>{tx('Rules accepted')}</th><th className="text-end">{tx('New prices')}</th><th className="text-end">{tx('First price')}</th><th className="text-end">{tx('Last price')}</th><th className="text-end">{sale ? tx('More by') : tx('Lower by')}</th><th className="text-end">{b.items.length === 1 ? tx('Rank') : tx('Won')}</th></tr></thead>
        <tbody>{firms.map(({ firm: f, ...x }) => <tr key={f.vendor}><td>{f.name}{f.state === 'out' && <span className="block text-[12px] text-muted">{events.find((e) => e.what === 'out' && e.vendor === f.vendor)?.text ?? tx('Out')}</span>}</td><td className="whitespace-nowrap">{f.accepted_at ? fmtDateTime(f.accepted_at) : tx('No')}</td><td className="text-end tabular-nums">{x.bids}</td><td className="text-end tabular-nums">{m(x.first)}</td><td className="text-end tabular-nums">{m(x.last)}</td><td className="text-end tabular-nums">{sale ? (x.first && x.last && x.last > x.first ? m(x.last - x.first) : '—') : x.first && x.last && x.last < x.first ? lower(x.first, x.last) : '—'}</td><td className="text-end tabular-nums">{b.items.length === 1 ? (x.won ? tx('Winner') : x.place ?? '—') : x.won}</td></tr>)}</tbody></table></div>

      {b.items.length > 1 && <><H>{tx('What was gained')}</H><div className="overflow-x-auto print:overflow-visible"><table className="tbl w-full"><thead><tr><th>{tx('Item')}</th><th>{tx('Winner')}</th><th className="text-end">{tx('Best first price')}</th><th className="text-end">{tx('Result')}</th><th className="text-end">{tx('Gain')}</th><th className="text-end">{tx('Target')}</th></tr></thead>
        <tbody>{b.items.map((i) => <tr key={i.id}><td>{i.name}</td><td>{i.shares ? i.shares.map((s) => `${name.get(s.vendor)} (${fmtNum(s.qty, 4)})`).join(', ') : i.winner ? name.get(i.winner) : tx('Nobody')}</td><td className="text-end tabular-nums">{m(i.first_best)}</td><td className="text-end tabular-nums">{shared ? m(i.shares?.reduce((t, s) => t + s.qty * s.price, 0)) : m(i.win_score)}</td><td className="text-end tabular-nums">{shared ? (() => { const v = i.shares?.reduce((t, s) => t + s.qty * s.price, 0), q = i.shares?.reduce((t, s) => t + s.qty, 0) ?? 0; return v != null && i.first_best && q >= (i.need ?? 0) - 1e-6 && v < i.first_best ? `${m(i.first_best - v)} (${lower(i.first_best, v)})` : '—'; })() : sale ? (i.first_best && i.win_score && i.win_score > i.first_best ? m(i.win_score - i.first_best) : '—') : i.first_best && i.win_score && i.win_score < i.first_best ? `${m(i.first_best - i.win_score)} (${lower(i.first_best, i.win_score)})` : '—'}</td><td className="text-end tabular-nums">{shared ? unitMoney(i.target, cur) : m(i.target)}</td></tr>)}</tbody></table></div></>}

      {b.packages && b.packages.length > 0 && <><H>{tx('Packages')}</H><Packages b={b} colour={colour} /></>}

      <H>{tx('How the prices moved')}</H>
      {b.items.slice(0, 30).map((i) => { const l = clocked ? [{ key: 'clock', name: tx('Price of the system'), color: '#f05c1c', bold: true, points: clockLine(b, i) }] : raceLines(b, i.id, colour); return (
        <section key={i.id} className="mb-5">{b.items.length > 1 && <h3 className="mb-1 break-after-avoid font-semibold">{i.name}</h3>}
          {l.length > 0 && <div className="card mb-2 break-inside-avoid p-3 print:border print:border-border"><RaceChart lines={l} from={start} to={stop} now={stop} height={230} currency={cur} refs={i.target ? [{ name: tx('Target'), value: i.target }] : []} /></div>}
          <BidTable b={b} list={list} item={i.id} colour={colour} full /></section>); })}
      {b.items.length > 30 && <p className="text-muted">{tx('The other items are in the Excel file.')}</p>}

      <H>{tx('Rules, and where somebody stepped in')}</H>
      <ul className="list-disc space-y-0.5 ps-5">{[...planTexts(a, engine), ...(a.ext_count ? [tx('It was extended {n} times.', { n: a.ext_count })] : [])].map((t) => <li key={t}>{t}</li>)}</ul>
      {hands.length ? <div className="overflow-x-auto print:overflow-visible"><table className="tbl mt-3 w-full"><tbody>{hands.map((x) => <tr key={x.key}><td className="w-40 whitespace-nowrap tabular-nums">{fmtDateTimeS(x.at)}</td><td>{x.text}</td></tr>)}</tbody></table></div> : <p className="mt-3">{tx('Nobody stepped in while it ran.')}</p>}

      <H>{tx('What was written')}</H>
      {said.length ? <div className="overflow-x-auto print:overflow-visible"><table className="tbl w-full"><tbody>{said.map((x) => <tr key={x.id}><td className="w-40 whitespace-nowrap tabular-nums">{fmtDateTime(x.at)}</td><td className="w-56">{x.kind === 'notice' ? tx('To all firms') : x.mine ? tx('To {name}', { name: name.get(x.vendor ?? '') ?? '—' }) : name.get(x.vendor ?? '') ?? '—'}<span className="block text-[12px] text-muted">{x.who}</span></td><td className="whitespace-pre-wrap">{x.body}</td></tr>)}</tbody></table></div> : <p>{tx('No message was written between the plan and the end.')}</p>}

      <H>{tx('What was decided')}</H>
      {decisions?.length ? <div className="overflow-x-auto print:overflow-visible"><table className="tbl w-full"><thead><tr><th>{tx('Firm')}</th><th>{tx('Outcome')}</th><th>{tx('Reason')}</th><th>{tx('Order')}</th></tr></thead><tbody>{decisions.map((d) => <tr key={d.vendor_id}><td>{name.get(d.vendor_id) ?? '—'}</td><td>{OUTCOME.find(([x]) => x === d.outcome)?.[1]}</td><td>{REASON.find(([x]) => x === d.reason_code)?.[1]}<span className="block text-[12px] text-muted">{d.reason_text}</span></td><td>{(orders ?? []).filter((o) => o.vendor_id === d.vendor_id).map((o) => o.number).join(', ') || '—'}</td></tr>)}</tbody></table></div> : <p>{tx('The award has not been written yet.')}</p>}
      <p className="mt-8 text-[12px] text-muted">{tx('Times are those of the server. Printed on {when}.', { when: `${fmtDateTime(b.now)}` })}</p>
    </div>
  );
}
