import Link from 'next/link';
import { Combine, MessageSquareQuote, Scale, Split } from 'lucide-react';
import CopyText from '@/components/CopyText';
import DateField from '@/components/DateField';
import { Empty, Field, Pill, Section, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { auctionHref, auctionState } from '@/lib/auction-links';
import { loadAuctions } from '@/lib/auction-links-server';
import { addDays } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { todayIst } from '@/lib/day';
import { fmtDay, fmtMoney, fmtNum, pctText } from '@/lib/format';
import { sums } from '@/lib/money-sums';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { firstPick, spreadText, volumeLetter, type Together } from '@/lib/together';
import { loadApart, loadLastPaid, loadTogether } from '@/lib/together-server';
import { tx, uiLocale } from '@/lib/tx';
import { PageTitle } from '../PageTitle';
import { askTogether, skipTogether, unskipTogether } from './actions';

type SP = { v?: string; code?: string };
const nq = (n: number) => fmtNum(n), DAYS = 180;

/** The same material on the requisitions of several sites: ask for one price, or use the best offer for all. */
export default async function BuyTogether(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst();
  const [{ groups, site, skips }, apart, rights] = await Promise.all([loadTogether(supabase), loadApart(supabase, DAYS), loadRights(supabase, 'procurement')]);
  const aside = (g: Together) => (skips.get(g.code)?.until ?? '') >= today, can = rights.has('procurement.rfq.create'), live = groups.filter((g) => !aside(g)), of: Record<string, Together[]> = { free: live.filter((g) => g.kind === 'free'), asked: live.filter((g) => g.kind === 'asked').sort((a, b) => Number(b.gaps.length > 0) - Number(a.gaps.length > 0)), aside: groups.filter(aside) };
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ v: sp.v, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/supply-chain/together${q ? `?${q}` : ''}`; };
  const sel = groups.find((g) => g.code === sp.code) ?? null, view = ['free', 'asked', 'apart', 'aside'].includes(sp.v ?? '') ? sp.v! : sel ? (aside(sel) ? 'aside' : sel.kind) : of.free.length ? 'free' : 'asked', rows = of[view] ?? [];
  const names = new Intl.DisplayNames([uiLocale()], { type: 'region' }), land = (c: string | null) => (c && /^[A-Z]{2}$/.test(c) ? names.of(c) ?? c : c ?? '—'), name = (id: string) => site(id)?.name ?? '—', gaps = live.flatMap((g) => g.gaps), sees = apart.length > 0 || gaps.length > 0;
  const days = (g: Together) => (g.from ? (g.from === g.to ? fmtDay(g.from) : `${fmtDay(g.from)} – ${fmtDay(g.to)}`) : '—');
  return (
    <div>
      <PageTitle title={tx('Buy together')} sub={tx('The same material stands on the requisitions of several sites, and nobody has ordered it yet. Ask for one price, or use the best offer of one site for all.')} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Can be asked once')} value={of.free.length} icon={Combine} tone={of.free.length ? 'gold' : 'ok'} href={url({ v: 'free', code: '' })} sub={tx('several sites, no price request yet')} />
          <Stat label={tx('Asked separately')} value={of.asked.length} icon={Split} href={url({ v: 'asked', code: '' })} sub={tx('every site has its own price request')} />
          <Stat label={tx('Difference between the offers')} value={gaps.length ? sums(gaps.map((g) => ({ amount: g.amount, cur: g.currency })), 2) : '—'} icon={MessageSquareQuote} tone={gaps.length ? 'warn' : undefined} href={url({ v: 'asked', code: '' })} sub={tx('if all sites of one country paid the lowest offer')} />
          <Stat label={tx('Paid more than another site')} value={apart.length ? sums(apart.map((a) => ({ amount: a.lost, cur: a.currency })), 2) : '—'} icon={Scale} href={url({ v: 'apart', code: '' })} sub={tx('in the last {n} days, bought apart', { n: DAYS })} />
        </StatGrid>
        <div className="card">
          <div className="px-2"><StatusTabs cur={view} href={(k) => url({ v: k, code: '' })} tabs={[{ k: 'free', l: tx('Ask once'), n: of.free.length, tone: 'gold' }, { k: 'asked', l: tx('Asked separately'), n: of.asked.length, tone: 'warn' }, { k: 'apart', l: tx('Bought apart'), n: apart.length, tone: 'muted' }, { k: 'aside', l: tx('Put aside'), n: of.aside.length, tone: 'muted' }]} /></div>
          {view === 'apart' ? (!apart.length ? <Empty title={tx('No material was bought apart at different prices')} text={sees ? undefined : tx('Prices are shown to those who may see order prices.')} /> : <>
            <p className="px-4 pt-3 text-[12px] text-muted">{tx('Orders of the last {n} days. Counted is only what a site paid above the price another site of the same country got within 45 days before or after.', { n: DAYS })}</p>
            <div className="overflow-x-auto"><table className="tbl mt-2 w-full"><thead><tr><th>{tx('Material')}</th><th className="hidden text-end md:table-cell">{tx('Spent')}</th><th className="text-end hidden sm:table-cell">{tx('Lowest and highest price')}</th><th className="text-end">{tx('Paid more')}</th></tr></thead>
              <tbody>{apart.slice(0, 100).map((a) => <tr key={`${a.code}${a.unit}${a.currency}${a.country}`}><td><b className="font-medium">{a.item}</b><div className="text-[12px] text-muted">{[a.code, land(a.country), tx('{n} orders of {m} sites', { n: a.orders, m: a.projects })].join(' · ')}</div></td><td className="hidden whitespace-nowrap text-end tabular-nums md:table-cell">{fmtMoney(a.spent)} {a.currency}</td>
                <td className="text-end hidden sm:table-cell"><span className="whitespace-nowrap tabular-nums">{fmtMoney(a.low, 4)} – {fmtMoney(a.high, 4)} {a.currency}</span><div className="text-[12px] text-muted">{tx('lowest:')} <Link href={`/app/orders/${a.low_po}`} className="text-gold hover:underline">{a.low_no}</Link> · {fmtDay(a.low_on)}</div></td>
                <td className="whitespace-nowrap text-end tabular-nums">{fmtMoney(a.lost)} {a.currency}<div className="text-[12px] text-muted">{pctText(fmtNum((a.lost / a.spent) * 100, 1))}</div></td></tr>)}</tbody></table></div></>)
          : !rows.length ? <Empty title={view === 'free' ? tx('No material waits to be asked for together') : tx('Nothing here')} text={view === 'free' && of.asked.length ? tx('Every site already has its own price request. See the offers under “Asked separately”.') : undefined} />
          : <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Material')}</th><th className="text-end">{tx('Qty')}</th><th className="hidden md:table-cell">{tx('Needed')}</th><th className="hidden sm:table-cell">{view === 'asked' ? tx('What the offers say') : view === 'aside' ? tx('Why') : tx('Price requests')}</th></tr></thead>
            <tbody>{rows.map((g) => { const say = view === 'aside' ? tx('{w}, until {d}', { w: skips.get(g.code)!.why, d: fmtDay(skips.get(g.code)!.until) }) : view === 'free' ? (g.asked.length ? tx('{n} lines free, {m} already asked', { n: g.free.length, m: g.asked.length }) : tx('none yet')) : g.gaps.length ? tx('{a} less with the lowest offer', { a: sums(g.gaps.map((x) => ({ amount: x.amount, cur: x.currency })), 2) }) : g.lines.some((l) => l.best) ? tx('no difference inside one country') : tx('no offer to compare'); return (
              <tr key={g.code} className={sel?.code === g.code ? 'bg-gold/10' : ''}><td><Link href={url({ v: view, code: g.code })} scroll={false} className="font-medium hover:underline">{g.item}</Link><div className="text-[12px] text-muted">{g.code} · {spreadText(g)}</div><div className={`mt-0.5 text-[12px] sm:hidden ${g.gaps.length && view === 'asked' ? 'text-warn' : 'text-muted'}`}>{say}</div></td>
                <td className="whitespace-nowrap text-end tabular-nums">{nq(g.lines.reduce((a, l) => a + l.qty, 0))} {g.unit}<div className="hidden text-[12px] text-muted sm:block">{g.sites.join(', ')}</div></td><td className="hidden whitespace-nowrap tabular-nums md:table-cell">{days(g)}</td><td className={`hidden text-[13px] sm:table-cell ${g.gaps.length && view === 'asked' ? 'text-warn' : 'text-muted'}`}>{say}</td></tr>); })}</tbody></table></div>}
        </div>
      </div>
      {sel && <Panel g={sel} />}
    </div>
  );

  async function Panel({ g }: { g: Together }) {
    const [paid, people, { data: org }] = await Promise.all([loadLastPaid(supabase, g.code), loadPeople(supabase), supabase.from('organizations').select('name').limit(1).maybeSingle()]);
    const ids = [...new Set(g.lines.map((l) => l.rfq_id).filter((x): x is string => !!x))], held = new Map((ids.length ? await loadAuctions(supabase, 365, { rfqs: ids }) : []).filter((a) => a.phase !== 'cancelled').reverse().map((a) => [a.rfq_id, a]));
    const pick = firstPick(g.free), skip = skips.get(g.code), off = aside(g), letter = (lang: 'tr' | 'en') => volumeLetter(g, name, org?.name ?? '', lang, fmtDay), last = new Map(paid.map((p) => [p.project_id, p])), abroad = new Set(g.lines.map((l) => l.country)).size > 1;
    return (
      <SidePanel wide title={g.item} sub={`${g.code} · ${spreadText(g)} · ${nq(g.lines.reduce((a, l) => a + l.qty, 0))} ${g.unit ?? ''}`} close={url({ v: view, code: '' })}>
        <div className="space-y-5">
          {off && skip && <div className="card flex flex-wrap items-center justify-between gap-3 p-4 text-[13px]"><span>{tx('Set aside until {d}: {w}', { d: fmtDay(skip.until), w: skip.why })}<span className="block text-[12px] text-muted">{people.name(skip.created_by)}</span></span>{can && <form action={unskipTogether}><input type="hidden" name="code" value={g.code} /><button className="btn-ghost">{tx('Put it back on the list')}</button></form>}</div>}
          {g.gaps.map((x) => <div key={`${x.currency}${x.offer.country}`} className="card border-l-2 border-l-warn p-4 text-[13px]"><p>{tx('{v} offers {p} for {s}. The other sites have higher offers for the same material.', { v: x.offer.best!.vendor, p: `${fmtMoney(x.offer.best!.price, 4)} ${x.currency}`, s: name(x.offer.project_id) })}</p><p className="mt-1 font-medium">{tx('The same price for all would save {a}.', { a: `${fmtMoney(x.amount)} ${x.currency}` })}</p></div>)}
          <Section title={tx('Who wants it?')} pad={false}><div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Site')}</th><th className="text-end">{tx('Qty')}</th><th className="hidden sm:table-cell">{tx('Price request')}</th><th className="text-end">{tx('Best offer')}</th></tr></thead>
            <tbody>{g.lines.map((l) => { const was = last.get(l.project_id); return <tr key={l.line_id}><td><Link href={`/app/requisitions/${l.mr_id}`} className="font-medium hover:underline">{name(l.project_id)}</Link><div className="text-[12px] text-muted">{[l.job, abroad ? land(l.country) : '', l.need_on ? tx('needed on {d}', { d: fmtDay(l.need_on) }) : ''].filter(Boolean).join(' · ')}</div>{was?.price && <div className="text-[12px] text-muted">{tx('last paid {p} on {d}', { p: `${fmtMoney(was.price, 4)} ${was.currency}`, d: fmtDay(was.on_day) })}</div>}{l.rfq_id && <Link href={`/app/rfq/${l.rfq_id}`} className="text-[12px] text-gold hover:underline sm:hidden">{l.rfq}</Link>}</td>
              <td className="whitespace-nowrap text-end tabular-nums">{nq(l.qty)} {l.unit}</td><td className="hidden sm:table-cell">{l.rfq_id ? <Link href={`/app/rfq/${l.rfq_id}`} className="whitespace-nowrap text-gold hover:underline">{l.rfq}</Link> : <span className="text-muted">{tx('none yet')}</span>}{l.rfq_id && held.has(l.rfq_id) && <div className="my-1"><Link href={auctionHref(held.get(l.rfq_id)!)}><Pill tone={auctionState(held.get(l.rfq_id)!, today).tone}>{tx('E-auction')}: {auctionState(held.get(l.rfq_id)!, today).text}</Pill></Link></div>}{l.offers > 0 && <div className="text-[12px] text-muted">{tx('{n} offers', { n: l.offers })}</div>}</td>
              <td className="text-end">{l.best ? <><span className="whitespace-nowrap tabular-nums">{fmtMoney(l.best.price, 4)} {l.best.currency}</span><div className="text-[12px] text-muted">{l.best.vendor}</div></> : '—'}</td></tr>; })}</tbody></table></div></Section>

          {can && g.free.length > 0 && <Section title={tx('Ask for one price')} sub={tx('One request with the lines of these sites. Every site still gets its own order and its own delivery.')}><form key={g.code} action={askTogether} className="space-y-3">
            <ul className="space-y-1.5">{g.free.map((l) => <li key={l.line_id}><label className="flex items-start gap-2 text-[13px]"><input type="checkbox" name="line" value={l.line_id} defaultChecked={pick.has(l.line_id)} className="mt-0.5" /><span>{name(l.project_id)} · {nq(l.qty)} {l.unit}{l.need_on ? ` · ${fmtDay(l.need_on)}` : ''}{!pick.has(l.line_id) && <span className="block text-[12px] text-muted">{tx('in another country: customs and transport are separate')}</span>}</span></label></li>)}</ul>
            <div className="grid items-start gap-3 sm:grid-cols-2"><Field label={tx('Title')} required><input name="title" required maxLength={200} defaultValue={g.item} className="input" /></Field><Field label={tx('Offers until')}><DateField name="due" min={today} defaultValue={addDays(today, 10)} /></Field></div>
            <p className="text-[12px] text-muted">{tx('If several firms answer, the request can go on as an auction. The sites then count as one quantity.')}</p>
            <button className="btn-gold">{tx('Open the price request')}</button></form></Section>}

          {g.asked.length > 0 && <details className="card p-4" open={!g.free.length && g.gaps.length > 0}><summary className="cursor-pointer text-[13px] font-semibold">{tx('Ready text: one price for the whole quantity')}</summary><p className="mt-2 text-[12px] text-muted">{tx('For the suppliers who already have a price request. Send it before the first order is written.')}</p><pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-canvas p-3 font-sans text-[13px]">{letter('tr')}</pre><div className="mt-3 flex flex-wrap gap-2"><CopyText text={letter('tr')} label={tx('Copy in Turkish')} /><CopyText text={letter('en')} label={tx('Copy in English')} /></div></details>}

          {can && !off && <details className="card p-4"><summary className="cursor-pointer text-[13px] font-semibold">{tx('Not together this time')}</summary><form action={skipTogether} className="mt-3 grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_170px_auto] sm:items-end"><input type="hidden" name="code" value={g.code} /><Field label={tx('Why')} required><input name="why" required minLength={3} maxLength={300} className="input" /></Field><Field label={tx('Look again on')} required><DateField name="until" required min={today} defaultValue={addDays(today, 60)} /></Field><button className="btn-ghost">{tx('Put aside')}</button></form></details>}
          {!g.lines.some((l) => l.best) && !paid.some((p) => p.price) && <p className="text-[12px] text-muted"><Pill tone="muted">{tx('no price')}</Pill> {tx('Prices are shown to those who may see order prices.')}</p>}
        </div>
      </SidePanel>
    );
  }
}
