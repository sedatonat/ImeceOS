import Link from 'next/link';
import { ChevronRight, Clock, MessageSquare } from 'lucide-react';
import { Pill } from '@/components/ui';
import { cardNote, inOrder, leftText, money, ownPrices, portal, stageOf, STAGES, type Home, type HomeRfq } from '@/lib/supplier';
import { tx } from '@/lib/tx';
import { join } from './actions';
import Ticking from './Ticking';

const SHOWN = 8; // finished ones above this stand on the list page

function Card({ r, now, as }: { r: HomeRfq; now: number; as?: string }) {
  const stage = stageOf(r, now), note = cardNote(r, now), p = ownPrices(r), a = r.auction, live = stage === 3 && a?.phase === 'live' && a.left != null;
  return (
    <Link href={portal(`/rfq/${r.id}`, as)} className={`card block space-y-2 rounded-xl p-3.5 transition hover:brightness-[1.02] ${live ? 'ink' : 'relief-sm'}`}>
      <b className="block font-medium leading-snug">{r.title}</b>
      <span className="block text-muted">{r.project ?? r.number}</span>
      {live ? (
        <span className="flex flex-wrap items-center justify-between gap-2"><span className="flex items-center gap-1.5"><Clock size={15} aria-hidden /><Ticking left={a!.left!} /></span>
          <b className="font-semibold">{a!.place ? tx('Place {n} now', { n: a!.place }) : a!.leads != null && a!.items > 1 ? tx('Leading in {n} of {m}', { n: a!.leads, m: a!.items }) : note.text}</b></span>
      ) : <span className="flex flex-wrap gap-1.5"><Pill tone={note.tone} dot={false}>{note.text}</Pill>{r.unread > 0 && <Pill tone="gold" dot={false}><MessageSquare size={12} aria-hidden />{r.unread}</Pill>}</span>}
      {p.first !== null ? (
        <span className="flex flex-wrap items-center gap-1.5 tabular-nums">{p.last !== p.first && <><span className="text-muted">{money(p.first, p.currency)}</span><ChevronRight size={12} aria-hidden className="text-muted" /></>}<b className="font-semibold">{money(p.last, p.currency)}</b></span>
      ) : <span className="block text-[12px] text-muted">{stage === 1 && r.priced ? tx('{n} of {m} items priced', { n: r.priced, m: r.lines }) : tx('{n} line items', { n: r.lines })}</span>}
    </Link>
  );
}

/** The start page of a firm: its RFQs go from left to right, from the invitation to the result. */
export default function Board({ home, as }: { home: Home; as?: string }) {
  const now = Date.parse(home.now), all = inOrder(home.rfqs, now), columns = STAGES.map((name, i) => ({ name, rows: all.filter((r) => stageOf(r, now) === i) }));
  return (
    <>
      <div className="mb-4 px-0.5"><h1 className="text-[22px] leading-tight sm:text-[25px]">{tx('Your RFQs')}</h1><p className="text-muted">{tx('The cards go from the invitation to the result, from left to right')}</p></div>
      {home.open.length > 0 && (
        <section aria-label={tx('Open to everybody')} className="-mx-3 mb-4 flex items-center gap-3 overflow-x-auto px-3 pb-3 pt-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-1">
          <h2 className="hidden shrink-0 pe-2 text-[15px] sm:block">{tx('Open to everybody')}</h2>
          {home.open.slice(0, 6).map((o) => (
            <div key={o.id} className="card flex w-[280px] shrink-0 items-center gap-3 px-3.5 py-2.5 sm:w-auto sm:flex-[1_1_250px]">
              <Link href={portal(`/rfq/${o.id}`, as)} className="min-w-0 flex-1"><b className="block truncate font-medium">{o.title}</b><span className="block truncate text-[12px] text-muted">{[o.project, o.closes_at && leftText(Date.parse(o.closes_at) - now)].filter(Boolean).join(' · ')}</span></Link>
              {!home.looking && <form action={join}><input type="hidden" name="rfq" value={o.id} /><button className="btn-ghost min-h-[34px] whitespace-nowrap px-3 py-1 text-[12px]">{tx('We are interested')}</button></form>}
            </div>))}
          {home.open.length > 6 && <Link href={portal('/rfqs', as, { show: 'open' })} className="shrink-0 underline">{tx('{n} more', { n: home.open.length - 6 })}</Link>}
        </section>)}
      {home.rfqs.length === 0 ? (
        <section className="card px-6 py-12 text-center"><h2 className="text-[17px]">{tx('No invitation yet')}</h2><p className="mx-auto mt-1 max-w-md text-muted">{tx('When a buyer invites your firm to an RFQ, it appears here and you get an e-mail.')}</p></section>
      ) : (
        <div className="-mx-3 grid snap-x snap-mandatory grid-cols-[repeat(5,264px)] gap-3.5 overflow-x-auto px-3 pb-5 pt-1 sm:mx-0 sm:px-1 xl:snap-none xl:grid-cols-5 xl:overflow-visible">
          {columns.map(({ name, rows }, i) => (
            <section key={name} aria-label={name} className="pressed min-h-[300px] snap-start space-y-3 rounded-xl px-3 py-3.5 lg:min-h-[420px]">
              <h2 className="flex justify-between px-1 text-[14px]"><span>{name}</span><span className="font-normal text-muted">{rows.length}</span></h2>
              {rows.slice(0, i === 4 ? SHOWN : 60).map((r) => <Card key={r.id + r.vendor} r={r} now={now} as={as} />)}
              {i === 4 && rows.length > SHOWN && <Link href={portal('/rfqs', as, { show: 'done' })} className="block px-1 text-[12px] underline">{tx('{n} more', { n: rows.length - SHOWN })}</Link>}
              {rows.length === 0 && <p className="px-1 text-[12px] text-muted">{tx('No card here.')}</p>}
            </section>))}
        </div>)}
    </>
  );
}
