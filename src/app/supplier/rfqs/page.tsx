import Link from 'next/link';
import { Pill } from '@/components/ui';
import { cardNote, inOrder, leftText, lower, money, nextDayText, ownPrices, portal, stageOf, STAGES } from '@/lib/supplier';
import { L, tx } from '@/lib/tx';
import { join } from '../actions';
import { inside } from '../data';
import Frame from '../Frame';

const SHOWS = L([['going', 'Going on'], ['open', 'Open to everybody'], ['done', 'Result announced'], ['all', 'All']]);

/** All RFQs of the firm in one table, with its first and its last price. */
export default async function SupplierRfqs(props: { searchParams: Promise<{ as?: string; show?: string; q?: string }> }) {
  const { as, show = 'going', q = '' } = await props.searchParams, { home } = await inside(as, '/supplier/rfqs'), now = Date.parse(home.now);
  const fold = (s: string) => s.toLocaleLowerCase('tr-TR'), hit = (...s: (string | null)[]) => !q || fold(s.join(' ')).includes(fold(q));
  const rows = inOrder(home.rfqs, now).filter((r) => (show === 'all' || (stageOf(r, now) === 4) === (show === 'done')) && hit(r.title, r.number, r.project)), open = home.open.filter((o) => hit(o.title, o.number, o.project));
  return (
    <Frame home={home} active="rfqs" as={as}>
      <h1 className="mb-4 text-[22px] sm:text-[25px]">{tx('RFQs')}</h1>
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          <nav className="seg max-w-full overflow-x-auto" aria-label={tx('Which RFQs')}>{SHOWS.map(([k, n]) => <Link key={k} href={portal('/rfqs', as, { show: k, q: q || undefined })} className={`whitespace-nowrap ${k === show ? 'on' : ''}`} aria-current={k === show ? 'page' : undefined}>{n}</Link>)}</nav>
          <form className="ms-auto w-full sm:w-64" data-nodraft><input type="hidden" name="show" value={show} />{as && <input type="hidden" name="as" value={as} />}<input name="q" defaultValue={q} type="search" className="input" placeholder={tx('Title, number or project')} aria-label={tx('Search')} /></form>
        </div>
        {show === 'open' ? (
          open.length === 0 ? <p className="px-4 py-10 text-center text-muted">{tx('Nothing is open to everybody at the moment.')}</p> : (
            <ul className="divide-y divide-border/70 border-t border-border/70">{open.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Link href={portal(`/rfq/${o.id}`, as)} className="min-w-0 flex-1 basis-56"><b className="block font-medium">{o.title}</b><span className="text-muted">{[o.number, o.project, tx('{n} line items', { n: o.lines })].filter(Boolean).join(' · ')}</span></Link>
                {o.closes_at && <span className="text-muted">{leftText(Date.parse(o.closes_at) - now)}</span>}
                {!home.looking && <form action={join}><input type="hidden" name="rfq" value={o.id} /><button className="btn-ghost whitespace-nowrap">{tx('We are interested')}</button></form>}
              </li>))}</ul>)
        ) : rows.length === 0 ? <p className="px-4 py-10 text-center text-muted">{q ? tx('Nothing fits your search.') : tx('No RFQ here.')}</p> : (
          <div className="overflow-x-auto">
            <table className="tbl min-w-[860px]">
              <thead><tr><th>{tx('RFQ')}</th><th>{tx('Stage')}</th><th>{tx('Last day')}</th><th className="text-end">{tx('Your first price')}</th><th className="text-end">{tx('Your last price')}</th><th className="text-end">{tx('Difference')}</th></tr></thead>
              <tbody>{rows.map((r) => { const p = ownPrices(r), n = cardNote(r, now), moved = p.first !== null && p.last !== null && p.last !== p.first; return (
                <tr key={r.id + r.vendor}>
                  <td><Link href={portal(`/rfq/${r.id}`, as)} className="block"><b className="font-medium">{r.title}</b><span className="block text-muted">{[r.number, r.project].filter(Boolean).join(' · ')}</span></Link></td>
                  <td><span className="block text-[12px] text-muted">{STAGES[stageOf(r, now)]}</span><Pill tone={n.tone} dot={false}>{n.text}</Pill></td>
                  <td className="whitespace-nowrap">{nextDayText(r, now)}</td>
                  <td className="whitespace-nowrap text-end tabular-nums text-muted">{money(p.first, p.currency)}</td><td className="whitespace-nowrap text-end font-medium tabular-nums">{money(p.last, p.currency)}</td>
                  <td className="whitespace-nowrap text-end tabular-nums">{moved ? <span className={p.last! < p.first! ? 'text-ok' : 'text-danger'}>{p.last! < p.first! ? tx('{p} lower', { p: lower(p.first!, p.last!) }) : tx('{p} higher', { p: lower(p.last! === 0 ? 1 : p.last!, p.first!) })}</span> : '—'}</td>
                </tr>); })}</tbody>
            </table>
          </div>)}
      </section>
    </Frame>
  );
}
