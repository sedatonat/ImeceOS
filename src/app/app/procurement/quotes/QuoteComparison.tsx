'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Empty, Pill, type Tone } from '@/components/ui';
import { fmtNum, fmtMoney } from '@/lib/format';
import { bestBid, firstOf, quoteOf, scoreBids, type BidLine, type BidVendor, type Quote, type Weights } from '@/lib/procurement';
import { daysBetween, percent, shortDay, shortUsd, total } from '@/lib/supply-chain';
import { L, tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { useUrlState } from '../../supply-chain/parts';
import { awardQuotes } from '../actions';

export type RfqOption = { id: string; number: string; title: string; open: boolean; due: string | null; project: string; bids: number };
type Rfq = RfqOption & { sealed: boolean; ordered: boolean; shared: boolean; undeclared: boolean; /** number of the auction that has decided */ auction: string | null; awarded: Record<string, string> };

const TECH: Record<string, string> = L({ accepted: 'Acceptable', conditional: 'Acceptable with conditions', rejected: 'Not acceptable', pending: 'Awaiting decision' });
const TECH_TONE: Record<string, Tone> = { accepted: 'ok', conditional: 'warn', rejected: 'danger', pending: 'muted' };
const START = '50,30,20';
const money = (n: number) => `$${fmtMoney(n)}`;

/** Items in rows, bidders in columns. Weights change the score at once; items can be split between bidders. */
export default function QuoteComparison({ options, rfq, lines = [], vendors = [], quotes = [] }: { options: RfqOption[]; rfq?: Rfq; lines?: BidLine[]; vendors?: BidVendor[]; quotes?: Quote[] }) {
  const router = useRouter();
  const [raw, setRaw] = useUrlState('w', START);
  const [pick, setPick] = useState<Record<string, string>>(rfq?.awarded ?? {});
  if (!rfq) return <div><PageTitle title={tx('Quote comparison')} /><Empty title={tx('No RFQ has a quote yet')} action={<Link href="/app/rfq" className="btn-gold">{tx('RFQs')}</Link>} /></div>;

  const part = (i: number) => { const v = Number(raw.split(',')[i]); return Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 0; };
  const w: Weights = { price: part(0), lead: part(1), record: part(2) }, sum = w.price + w.lead + w.record || 1;
  const bids = scoreBids(lines, vendors, quotes, w), best = bestBid(bids);
  const est = lines.every((l) => l.est !== null) ? total(lines, (l) => l.est! * l.qty) : null;
  const low = Math.min(...bids.filter((b) => b.full).map((b) => b.total)), need = lines.map((l) => l.need).filter((d): d is string => !!d).sort()[0];
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }), left = need ? daysBetween(today, need) : null;
  const chosen = lines.filter((l) => pick[l.id]), chosenUsd = total(chosen, (l) => (quoteOf(quotes, l.id, pick[l.id])?.price ?? 0) * l.qty);
  const locked = rfq.sealed || rfq.ordered || rfq.shared || rfq.undeclared || !!rfq.auction;
  // What the first round asked, where a later one changed it: a price round or an auction.
  const before = (b: { id: string; full: boolean }) => (b.full && lines.some((l) => firstOf(quotes, l.id, b.id) !== null) ? total(lines, (l) => (firstOf(quotes, l.id, b.id) ?? quoteOf(quotes, l.id, b.id)?.price ?? 0) * l.qty) : null), moved = bids.some((b) => before(b) !== null);
  const can = (l: BidLine, v: BidVendor) => { const q = quoteOf(quotes, l.id, v.id); return !!q?.price && q.compliant && v.tech !== 'rejected' && !v.conflict; };
  const giveAll = (v: BidVendor) => setPick(Object.fromEntries(lines.filter((l) => can(l, v)).map((l) => [l.id, v.id])));
  const slider = (i: number, label: string) => (
    <label key={i} className="min-w-[150px] flex-1 text-[13px]"><span className="flex justify-between"><span>{label}</span><b className="font-semibold tabular-nums">{percent((part(i) / sum) * 100)}</b></span>
      <input type="range" min={0} max={100} step={5} value={part(i)} onChange={(e) => setRaw([0, 1, 2].map((k) => (k === i ? e.target.value : part(k))).join(','))} className="mt-1 w-full accent-gold" /></label>);
  // What an auction has decided stands; only without one the best score is a suggestion.
  const winners = rfq.auction ? bids.filter((b) => lines.some((l) => rfq.awarded[l.id] === b.id)).map((b) => { const own = lines.filter((l) => rfq.awarded[l.id] === b.id); return { id: b.id, name: b.name, n: own.length, usd: total(own, (l) => (quoteOf(quotes, l.id, b.id)?.price ?? 0) * l.qty) }; }) : [];
  const tint = (id: string) => ((winners.length ? winners.some((b) => b.id === id) : best?.id === id) ? 'bg-gold/10' : '');
  const against = (usd: number) => est !== null && est > 0 && <p className={`mt-2 ${usd <= est ? 'text-ok' : 'text-danger'}`}>{usd <= est ? tx('{a} below the estimate', { a: shortUsd(est - usd) }) : tx('{a} above the estimate', { a: shortUsd(usd - est) })}</p>;
  const foot: [string, (b: (typeof bids)[number]) => React.ReactNode][] = [
    [tx('Total'), (b) => <b className="text-[15px] font-semibold">{shortUsd(b.total)}{!b.full && <span className="block text-[11px] font-normal text-warn">{tx('not every item quoted')}</span>}</b>],
    ...(moved ? [[tx('First price'), (b: (typeof bids)[number]) => { const was = before(b); return was === null ? <span className="text-muted">{tx('unchanged')}</span> : <>{shortUsd(was)}<span className={`block text-[12px] ${b.total < was ? 'text-ok' : 'text-danger'}`}>{b.total < was ? tx('{p} lower', { p: percent((1 - b.total / was) * 100, 1) }) : tx('{p} higher', { p: percent((b.total / was - 1) * 100, 1) })}</span></>; }] as [string, (b: (typeof bids)[number]) => React.ReactNode]] : []),
    [tx('Delivery'), (b) => (b.lead === null ? '—' : <>{tx('{n} days', { n: b.lead })}{left !== null && b.lead > left && <span className="block text-[12px] text-danger">{tx('{n} days too late', { n: b.lead - left })}</span>}</>)],
    [tx('Payment'), (b) => b.terms ?? '—'],
    [tx('Technical result'), (b) => <Pill tone={TECH_TONE[b.tech] ?? 'muted'}>{TECH[b.tech] ?? b.tech}</Pill>],
    [tx('On time and in full'), (b) => (b.otif === null ? <span className="text-muted">{tx('no record')}</span> : percent(b.otif))],
    [tx('Score'), (b) => <b className="text-[18px] font-semibold">{fmtNum(b.score, 0)}</b>],
  ];
  return (
    <div>
      <PageTitle title={tx('Quote comparison')} sub={`${rfq.title}${rfq.project ? ` · ${rfq.project}` : ''}`}>
        <select className="input max-w-full sm:w-[360px]" value={rfq.id} aria-label={tx('RFQ')} onChange={(e) => router.push(`?rfq=${e.target.value}${raw === START ? '' : `&w=${raw}`}`)}>
          {[true, false].map((o) => { const g = options.filter((x) => x.open === o); return g.length > 0 && <optgroup key={String(o)} label={o ? tx('Open') : tx('Recently awarded')}>{g.map((x) => <option key={x.id} value={x.id}>{x.number} · {x.title} ({x.bids})</option>)}</optgroup>; })}
        </select>
      </PageTitle>
      {rfq.sealed ? <Empty title={tx('Sealed bid')} text={tx('Prices are hidden until the bids are opened.')} /> : (
        <div className="grid items-start gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_300px]">
          <section className="card overflow-hidden">
            <div className="flex flex-wrap gap-x-8 gap-y-3 p-4">{slider(0, tx('Price'))}{slider(1, tx('Delivery time'))}{slider(2, tx('Delivery record'))}</div>
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={tx('Quote comparison')}>
              <table className="tbl min-w-full">
                <thead><tr><th className="min-w-[200px]">{tx('Item')}</th>{bids.map((b) => <th key={b.id} className={`min-w-[150px] !whitespace-normal !text-end align-bottom ${tint(b.id)}`}><Link href={`/app/vendors/${b.id}`} className="text-[13px] font-semibold text-ink hover:text-gold">{b.name}</Link></th>)}</tr></thead>
                <tbody>
                  {lines.map((l) => {
                    const prices = vendors.map((v) => quoteOf(quotes, l.id, v.id)?.price).filter((p): p is number => !!p), min = Math.min(...prices);
                    return (
                      <tr key={l.id}>
                        <td><span className="block font-medium">{l.description}</span><span className="block text-[12px] text-muted">{fmtNum(l.qty)} {l.unit}{l.est !== null && ` · ${tx('estimate {a}', { a: money(l.est) })}`}{l.need && ` · ${shortDay(l.need)}`}</span></td>
                        {bids.map((b) => {
                          const q = quoteOf(quotes, l.id, b.id), on = pick[l.id] === b.id, was = firstOf(quotes, l.id, b.id);
                          if (!q?.price) return <td key={b.id} className={`text-end text-muted ${tint(b.id)}`}>{tx('no quote')}</td>;
                          return (
                            <td key={b.id} className={`!p-1 ${tint(b.id)}`}>
                              <button type="button" disabled={locked || !can(l, b)} aria-pressed={on} aria-label={`${l.description}, ${b.name}, ${money(q.price)}`} onClick={() => setPick(({ [l.id]: was, ...rest }) => (was === b.id ? rest : { ...rest, [l.id]: b.id }))} className={`block w-full rounded-md px-2.5 py-1.5 text-end tabular-nums ${on ? 'bg-ink text-surface' : 'enabled:hover:bg-surface-2'}`}>
                                <span className={q.price === min ? 'font-semibold' : ''}>{money(q.price)}</span>{q.price === min && prices.length > 1 && <span className="ms-1 text-[11px]">{tx('lowest')}</span>}
                                <span className="block text-[12px] opacity-75">{!q.compliant ? tx('does not meet the request') : l.est ? tx('{a} against the estimate', { a: `${q.price > l.est ? '+' : ''}${percent((q.price / l.est - 1) * 100, 1)}` }) : ''}</span>
                                {was !== null && <span className="block text-[12px] opacity-75">{tx('first {a}', { a: money(was) })}</span>}
                              </button>
                            </td>);
                        })}
                      </tr>);
                  })}
                  {foot.map(([label, f]) => <tr key={label}><td className="text-muted">{label}</td>{bids.map((b) => <td key={b.id} className={`text-end ${tint(b.id)}`}>{f(b)}</td>)}</tr>)}
                  {!locked && <tr><td />{bids.map((b) => <td key={b.id} className={`text-end ${tint(b.id)}`}><button type="button" disabled={!lines.some((l) => can(l, b))} onClick={() => giveAll(b)} className={best?.id === b.id ? 'btn-gold' : 'btn-ghost'}>{tx('Give all')}</button></td>)}</tr>}
                </tbody>
              </table>
            </div>
          </section>
          <aside className="space-y-5">
            <section className="card ink p-5 text-[13px]">
              <p className="text-muted">{winners.length ? tx('Winner of the auction {no}', { no: rfq.auction }) : tx('Suggestion')}</p>
              {winners.length ? <>{winners.map((b) => <div key={b.id} className="my-1.5"><p className="text-[19px] font-semibold leading-tight">{b.name}</p><p>{shortUsd(b.usd)} · {tx('{n} line items', { n: b.n })}</p></div>)}{chosen.length === lines.length && against(chosenUsd)}</> : best ? (
                <>
                  <p className="my-1.5 text-[19px] font-semibold leading-tight">{best.name}</p>
                  <p>{best.total <= low ? tx('Lowest total.') : tx('{a} more than the lowest total.', { a: shortUsd(best.total - low) })} {best.lead !== null && tx('Delivers in {n} days.', { n: best.lead })}</p>
                  {against(best.total)}
                </>
              ) : <p className="mt-1.5">{tx('No bidder has quoted every item and passed the technical review. You can still split the items.')}</p>}
            </section>
            <section className="card p-5 text-[13px]">
              <h2 className="text-[15px] font-semibold">{tx('Your choice')}</h2>
              {rfq.auction && !rfq.ordered ? <><p className="mt-2">{tx('The auction {no} has decided. Its result is binding, so nothing is chosen here.', { no: rfq.auction })}</p><Link href={`/app/rfq/${rfq.id}?sekme=odul`} className="btn-gold mt-3">{tx('Go to the award')}</Link><br /></> : rfq.ordered ? <p className="mt-2 text-muted">{tx('An order has been opened from this RFQ, so the award can no longer be changed here.')}</p> : rfq.shared ? (
                <p className="mt-2 text-muted">{tx('An item is shared between vendors by quantity. Change this award on the RFQ page.')}</p>) : rfq.undeclared ? (
                <p className="mt-2 text-warn">{tx('First fill in the conflict-of-interest declaration below. Then you can choose.')}</p>) : chosen.length ? (
                <form action={awardQuotes}>
                  <input type="hidden" name="rfq_id" value={rfq.id} />
                  {chosen.map((l) => <input key={l.id} type="hidden" name={`a_${l.id}_${pick[l.id]}`} value={l.qty} />)}
                  <p className="mt-2 text-[24px] font-semibold tabular-nums">{shortUsd(chosenUsd)}</p>
                  <p className="text-muted">{tx('{n} of {m} items, {k} vendors', { n: chosen.length, m: lines.length, k: new Set(chosen.map((l) => pick[l.id])).size })}</p>
                  <button className="btn-gold mt-4">{tx('Save the award')}</button>
                  <p className="mt-2 text-[12px] text-muted">{tx('Next you create the order on the RFQ page. Until then the award can be changed.')}</p>
                </form>
              ) : <p className="mt-2 text-muted">{tx('Click a price to give that item to the vendor. Items can go to different vendors.')}</p>}
              <Link href={`/app/rfq/${rfq.id}`} className="mt-3 inline-block text-gold hover:underline">{tx('Open the RFQ')}</Link>
            </section>
          </aside>
        </div>)}
    </div>
  );
}
