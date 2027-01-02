import Link from 'next/link';
import { ArrowLeft, Check, Flag, Trophy } from 'lucide-react';
import { Pill } from '@/components/ui';
import { fmtDay, fmtNum } from '@/lib/format';
import type { Live } from '@/lib/auction';
import { cardNote, leftText, LOST_WHY, lower, money, NO_WHY, ownPrices, portal, ROUND_NAME, stageOf, STAGES, type OneRfq } from '@/lib/supplier';
import { lastDay } from '@/lib/supplier-dates';
import { L, tx } from '@/lib/tx';
import { acknowledge, answerInvitation, join } from '../../actions';
import Ask from '../../Ask';
import AuctionHere from '../../AuctionHere';
import { inside } from '../../data';
import Files from '../../Files';
import Frame from '../../Frame';
import Here from '../../Here';
import { oneRfq } from '../../one';
import Quote from '../../Quote';
import Talk from '../../Talk';

const PRICING: Record<string, string> = L({ unit_price: 'Unit prices', lump_sum: 'Lump sum', cost_plus: 'Cost plus fee', rate: 'Rates' });

/** The steps from the invitation to the result. The auction is one of them only where there is one. */
const Steps = ({ now, auction }: { now: number; auction: boolean }) => (
  <ol className="card grid auto-cols-fr grid-flow-col px-2 py-4">
    {STAGES.map((s, i) => { if (i === 3 && !auction) return null; const done = i < now || (now === 4 && i === 4), cur = i === now && !done; return (
      <li key={s} aria-current={i === now ? 'step' : undefined} className={`relative pt-[23px] text-center text-[11px] leading-tight sm:text-[12px] ${i === now ? 'font-semibold text-ink' : 'text-muted'}`}>
        {i > 0 && <i aria-hidden className={`absolute left-0 right-1/2 top-[7px] h-[3px] ${i <= now ? 'bg-side' : 'bg-border'}`} />}{i < 4 && <i aria-hidden className={`absolute left-1/2 right-0 top-[7px] h-[3px] ${i < now ? 'bg-side' : 'bg-border'}`} />}
        <i aria-hidden className={`absolute left-1/2 top-0 h-[17px] w-[17px] -translate-x-1/2 rounded-full border-[3px] ${cur ? 'border-gold bg-gold' : done ? 'border-side bg-side' : 'border-border bg-surface'}`} />{i === 0 && now > 0 ? tx('Invitation') : s}
      </li>); })}
  </ol>);

function Outcome({ r }: { r: OneRfq }) {
  const x = r.result;
  if (!x) return null;
  const won = x.state === 'won', Icon = won ? Trophy : Flag;
  return (
    <section className={`card flex items-center gap-4 px-5 py-4 ${won ? 'ink' : ''}`}><Icon size={30} aria-hidden className="shrink-0" />
      <div><h2 className="text-[19px]">{x.state === 'cancelled' ? tx('This RFQ was cancelled') : won ? tx('You won') : x.place ? tx('Your place: {n} of {m}', { n: x.place, m: x.of ?? x.place }) : tx('The order went to another firm')}</h2>
        <p className="text-muted">{x.state === 'cancelled' ? tx('Nobody gets an order from it.') : won ? [x.items && tx('{n} line items are yours.', { n: x.items }), x.orders?.length ? tx('Order: {list}', { list: x.orders.join(', ') }) : tx('The order follows.')].filter(Boolean).join(' ') : `${LOST_WHY[x.reason ?? ''] ?? LOST_WHY.other} ${tx('Thank you for your quote.')}`}</p></div>
    </section>);
}

/** Will you quote? Yes needs the rules accepted once; No needs a reason. */
function Answer({ r, closes }: { r: OneRfq; closes: string | null }) {
  return (
    <section className="card p-4 sm:p-5">
      <h2 className="text-[17px]">{r.answer === 'no' ? tx('You have declined') : tx('Will you send a quote?')}</h2>
      <p className="mt-0.5 text-muted">{r.answer === 'no' ? tx('You can still change your mind until the closing time.') : tx('The buyer sees your answer at once.')}{closes ? ` ${closes}` : ''}</p>
      <form action={answerInvitation} data-nodraft className="mt-4 space-y-3"><input type="hidden" name="rfq" value={r.id} />
        <label className="flex items-start gap-2.5"><input type="checkbox" name="terms" defaultChecked={!!r.terms_at} className="mt-1" /><span>{tx('I accept the rules: our prices are binding until their date, we do not talk to other bidders about them, and if an auction follows, its result is binding.')}</span></label>
        <button name="answer" value="yes" className="btn-gold min-h-[44px] max-sm:w-full">{tx('We will quote')}</button>
      </form>
      {r.answer !== 'no' && (
        <details className="mt-4 border-t border-border/70 pt-3"><summary className="cursor-pointer text-muted">{tx('We will not quote')}</summary>
          <form action={answerInvitation} data-nodraft className="mt-3 grid grid-cols-1 items-end gap-3 sm:grid-cols-[220px_minmax(0,1fr)_auto]"><input type="hidden" name="rfq" value={r.id} />
            <label className="block"><span className="label">{tx('Reason')}</span><select name="reason" className="input" required defaultValue=""><option value="" disabled>{tx('Choose')}</option>{NO_WHY.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
            <label className="block"><span className="label">{tx('Note')}</span><input name="note" className="input" maxLength={500} /></label><button name="answer" value="no" className="btn-ghost">{tx('Tell the buyer')}</button>
          </form></details>)}
    </section>);
}

/** Every price the firm has given, in order, and how far it came down. */
function Path({ r }: { r: OneRfq }) {
  const p = r.rounds.filter((x) => x.total !== null && !x.carried), first = p[0], last = p[p.length - 1];
  if (!p.length) return null;
  return (
    <section className="card p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-[15px]">{tx('The path of your price')}</h2>{p.length > 1 && last.total! < first.total! && last.currency === first.currency && <span className="text-ok">{tx('{p} lower in total', { p: lower(first.total!, last.total!) })}</span>}</div>
      <ol className="flex flex-wrap gap-2.5">{p.map((x, i) => { const end = i === p.length - 1, before = p[i - 1]; return (
        <li key={x.round} className={`grid flex-[1_1_150px] gap-0.5 rounded-lg px-3.5 py-3 ${end ? 'ink card' : 'pressed'}`}><span className="text-[12px] text-muted">{ROUND_NAME[x.reason] ?? ROUND_NAME.other}{x.sent_at ? `, ${fmtDay(x.sent_at)}` : ''}</span><b className="text-[19px] font-semibold tabular-nums">{money(x.total, x.currency)}</b>
          <span className="text-[12px]">{x.sealed ? tx('In a closed envelope') : before && before.currency === x.currency ? (x.total! < before.total! ? tx('{p} lower', { p: lower(before.total!, x.total!) }) : x.total! > before.total! ? tx('Higher than before') : tx('No change')) : tx('Start')}</span></li>); })}</ol>
    </section>);
}

/** What is asked, with the own prices beside it once there are any. */
function Items({ r }: { r: OneRfq }) {
  const sent = new Map((r.sent?.lines ?? []).map((l) => [l.id, l.price])), prices = r.lines.some((l) => l.last != null || sent.get(l.id) != null), cur = r.sent?.currency ?? ownPrices(r).currency ?? r.terms.currency;
  return (
    <section className="card overflow-hidden">
      <div className="flex items-baseline justify-between px-4 pb-2 pt-3.5"><h2 className="text-[15px]">{tx('Items')}</h2><span className="text-[12px] text-muted">{tx('{n} line items', { n: r.lines.length })}</span></div>
      <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Item')}</th><th className="text-end">{tx('Qty')}</th>{prices && <th className="text-end">{tx('Your unit price')}</th>}</tr></thead>
        <tbody>{r.lines.map((l) => <tr key={l.id}><td className="min-w-[170px]">{l.item}<span className="block text-[12px] text-muted">{[l.code, l.brand, l.model, l.maker, l.size, l.needed && tx('Needed on {d}', { d: fmtDay(l.needed) })].filter(Boolean).join(' · ')}</span></td><td className="whitespace-nowrap text-end tabular-nums">{fmtNum(l.qty)} {l.unit}</td>{prices && <td className="whitespace-nowrap text-end tabular-nums">{money(sent.get(l.id) ?? l.last, cur)}</td>}</tr>)}</tbody></table></div>
    </section>);
}

function Terms({ r }: { r: OneRfq }) {
  const t = r.terms, rows = ([[tx('Currency'), t.currency], [tx('Pricing'), t.pricing && (PRICING[t.pricing] ?? t.pricing)], [tx('Payment'), t.payment], [tx('Delivery'), [t.incoterm, t.address].filter(Boolean).join(' · ')], [tx('Latest delivery'), t.latest_delivery && fmtDay(t.latest_delivery)], [tx('Partial delivery'), t.partial == null ? null : t.partial ? tx('Possible') : tx('Not possible')],
    [tx('Prices valid until'), t.valid_until], [tx('Bonds and warranties'), t.bonds], [tx('How quotes are compared'), t.criteria], [tx('Instructions'), t.instructions], [tx('Two envelopes'), r.two_step ? tx('The technical part is opened first, prices only of firms that pass.') : null]] as [string, string | null | undefined][]).filter(([, v]) => v);
  return rows.length === 0 ? null : <section className="card p-4"><h2 className="mb-2 text-[15px]">{tx('Terms')}</h2><dl className="space-y-2">{rows.map(([k, v]) => <div key={k}><dt className="text-[12px] text-muted">{k}</dt><dd className="whitespace-pre-wrap break-words">{v}</dd></div>)}</dl></section>;
}

/** One RFQ of the firm from the invitation to the result: prices, talk, papers, questions, auction. */
export default async function SupplierRfq(props: { params: Promise<{ id: string }>; searchParams: Promise<{ as?: string; view?: string }> }) {
  const [{ id }, { as, view }] = await Promise.all([props.params, props.searchParams]), { home, supabase } = await inside(as, `/supplier/rfq/${id}`), r = await oneRfq(supabase, id, as);
  const now = Date.parse(r.now), priced = r.draft?.lines.filter((l) => l.price != null).length ?? null, standing = { ...r, result: r.result ?? null, priced, hold: r.hold }, stage = stageOf(standing, now), note = cardNote(standing, now);
  const left = r.closes_at ? Date.parse(r.closes_at) - now : null, running = r.status === 'open' && (left === null || left > 0), may = !r.looking && r.invited && running && !r.hold && !r.out;
  const when = lastDay(r), quoting = may && r.answer === 'yes' && !!r.terms_at, news = r.addenda.filter((a) => !a.seen);
  // While the auction lasts, and until its result is out, the page opens with it.
  const going = !!r.auction && (['soon', 'live', 'paused', 'closing', 'between'].includes(r.auction.phase) || (r.auction.phase === 'ended' && !r.result)), auction = r.auction && (view === 'auction' || (going && view !== 'rfq')), live = auction ? ((await supabase.rpc('sp_auction', { p_rfq: id, p_as: as ?? null })).data as Live | null) : null;
  return (
    <Frame home={home} active="rfqs" as={as} bar={!live}>
      {!r.looking && r.invited && <Here rfq={r.id} />}
      <Link href={portal('', as)} className="mb-3 inline-flex items-center gap-1.5 text-muted hover:text-ink"><ArrowLeft size={16} aria-hidden />{tx('Back to the board')}</Link>
      <header className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="min-w-0 flex-1 basis-72"><h1 className="text-[22px] leading-tight sm:text-[24px]">{r.title}</h1><p className="text-muted">{[r.number, r.project, r.buyer].filter(Boolean).join(' · ')}</p></div>
        {r.auction && <nav className="seg" aria-label={tx('View')}><Link href={portal(`/rfq/${id}`, as, { view: 'auction' })} className={live ? 'on' : ''} aria-current={live ? 'page' : undefined}>{tx('Auction')}</Link><Link href={portal(`/rfq/${id}`, as, { view: 'rfq' })} className={live ? '' : 'on'} aria-current={live ? undefined : 'page'}>{tx('RFQ')}</Link></nav>}
        {when && running && !live && !r.out && <span className="text-end"><span className="block text-[12px] text-muted">{tx('Closing')}</span><b className="font-semibold">{when}</b> <span className="text-muted">({leftText(left!)})</span></span>}
        {r.invited && !(running && left !== null && note.text === leftText(left)) && <Pill tone={note.tone} dot={false}>{note.text}</Pill>}
      </header>
      {live ? <AuctionHere key={live.id} rfq={r.id} as={as} first={live} lines={r.lines}><Talk rfq={r} /></AuctionHere> : <>
      {r.invited && (stage < 4 || r.rounds.some((x) => x.total !== null)) && <div className="mb-5"><Steps now={stage} auction={!!r.auction} /></div>}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Outcome r={r} />
          {r.out && !r.result && <section className="card flex items-center gap-4 px-5 py-4"><Flag size={26} aria-hidden className="shrink-0 text-muted" /><div><h2 className="text-[17px]">{tx('The buyer has closed this request for your firm')}</h2><p className="text-muted">{tx('You can still read it and write to the buyer.')}</p></div></section>}
          {!r.invited && !r.looking && (
            <section className="card flex flex-wrap items-center gap-4 p-5"><div className="min-w-0 flex-1 basis-64"><h2 className="text-[17px]">{tx('This RFQ is open to everybody')}</h2><p className="text-muted">{tx('Join it to ask questions and send a price.')}</p></div><form action={join}><input type="hidden" name="rfq" value={r.id} /><button className="btn-gold">{tx('We are interested')}</button></form></section>)}
          {news.length > 0 && !r.looking && r.invited && (
            <section className="card overflow-hidden"><h2 className="px-4 pb-2 pt-3.5 text-[15px]">{tx('Something has changed')}</h2><ul className="divide-y divide-border/70 border-t border-border/70">{news.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 bg-warn/10 px-4 py-3"><div className="min-w-0 flex-1 basis-60"><b className="font-medium">{a.title ?? tx('Addendum {n}', { n: a.no })}</b>{a.body && <p className="whitespace-pre-wrap">{a.body}</p>}{a.new_due && <p>{tx('New closing date: {d}', { d: fmtDay(a.new_due) })}</p>}</div><form action={acknowledge}><input type="hidden" name="id" value={a.id} /><button className="btn-ghost gap-1.5"><Check size={15} aria-hidden />{tx('I have read it')}</button></form></li>))}</ul></section>)}
          {may && !quoting && <Answer r={r} closes={when ? tx('Closing: {when}', { when }) : null} />}
          <Path r={r} />
          {quoting ? <Quote key={`${r.round}-${r.sent ? r.rounds.find((x) => x.round === r.round)?.sent_at : ''}`} rfq={r} /> : <Items r={r} />}
          {r.invited && <Ask rfq={r} may={may && (!r.questions_until || Date.parse(r.questions_until) > now)} />}
        </div>
        <div className="space-y-5"><Talk rfq={r} /><Files rfq={r.id} folder={r.folder} files={r.files} looking={r.looking} add={may && r.answer !== 'no'} />
          {r.addenda.length > news.length && <section className="card p-4"><h2 className="mb-2 text-[15px]">{tx('Changes you have read')}</h2><ul className="space-y-2">{r.addenda.filter((a) => a.seen).map((a) => <li key={a.id}><b className="font-medium">{a.title ?? tx('Addendum {n}', { n: a.no })}</b> <span className="text-[12px] text-muted">{fmtDay(a.at)}</span>{a.body && <p className="whitespace-pre-wrap text-muted">{a.body}</p>}</li>)}</ul></section>}
          <Terms r={r} /></div>
      </div></>}
    </Frame>
  );
}
