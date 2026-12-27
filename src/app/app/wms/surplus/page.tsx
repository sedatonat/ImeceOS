import Link from 'next/link';
import { ArrowLeftRight, Boxes, Coins, MessageSquareQuote } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import { Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { sums } from '@/lib/money-sums';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { shortUsd } from '@/lib/supply-chain';
import { todayIst } from '@/lib/day';
import { loadAsks, loadNeeds } from '@/lib/supply-gaps-server';
import { askOpen, ASK_STATUS, ASK_TONE, canGive, saved, type Ask, type Need, type Spot } from '@/lib/surplus';
import { tx } from '@/lib/tx';
import { fold } from '@/lib/wms-pages';
import { loadStock } from '@/lib/wms-pages-server';
import { PageTitle } from '../../supply-chain/PageTitle';
import { answerAsk, askSite, cancelAsk, sendAsk } from './actions';
import { numberInput } from '@/lib/number';

type SP = { v?: string; p?: string; mr?: string; line?: string; id?: string };
const nq = (n: number) => fmtNum(n, n % 1 ? 2 : 0);

/** What one site wants to buy while another site has more of it than it uses. */
export default async function Surplus(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst();
  const [needs, asks, places, houses, rights, buying, people, stock] = await Promise.all([loadNeeds(supabase, sp.mr), loadAsks(supabase), supabase.from('projects').select('id, job_no, name, country, is_active').order('job_no').limit(500), supabase.from('warehouses').select('id, name, project_id').limit(1000), loadRights(supabase, 'warehouse'), loadRights(supabase, 'procurement'), loadPeople(supabase), sp.v === 'left' ? loadStock() : null]);
  const by = new Map((places.data ?? []).map((p) => [p.id as string, p])), name = (id: string | null) => (id ? by.get(id)?.name ?? '—' : '—'), land = (id: string) => by.get(id)?.country ?? null, house = (id: string) => (houses.data ?? []).find((w) => w.id === id)?.name ?? '—', near = (n: Need, s: Spot) => land(n.project_id) === land(s.project_id);
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ v: sp.v, p: sp.p, mr: sp.mr, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/wms/surplus${q ? `?${q}` : ''}`; };
  const list = needs.filter((n) => !sp.p || n.project_id === sp.p), home = list.filter((n) => n.at.some((s) => near(n, s))), abroad = list.filter((n) => !n.at.some((s) => near(n, s)));
  const view = ['abroad', 'asks', 'left'].includes(sp.v ?? '') ? sp.v! : sp.mr && !home.length && abroad.length ? 'abroad' : 'needs', rows = view === 'abroad' ? abroad : home, top = (n: Need) => n.at.find((s) => near(n, s)) ?? n.at[0];
  const ask = rights.has('warehouse.project_transfers.create') || buying.has('procurement.mr.create'), give = rights.has('warehouse.project_transfers.create'), open = asks.filter(askOpen), wait = open.filter((a) => a.status === 'asked'), sel = needs.find((n) => n.id === sp.line) ?? null, one = asks.find((a) => a.id === sp.id) ?? null;
  const sites = [...new Set(needs.map((n) => n.project_id))].map((id) => ({ id, name: name(id) })).sort((a, b) => a.name.localeCompare(b.name, 'tr')), money = sums(home.map((n) => saved(n, top(n))).map((s) => ({ amount: s?.amount, cur: s?.cur })), 2);
  // Goods still lying at projects that are over, with the open needs they could cover
  const over = new Set((places.data ?? []).filter((p) => !p.is_active).map((p) => p.id as string)), closed = new Map((houses.data ?? []).filter((w) => over.has(w.project_id)).map((w) => [w.id as string, w.project_id as string]));
  const rest = (stock?.stock ?? []).filter((s) => closed.has(s.wh) && s.qty > 0).map((s) => { const key = fold(s.item.description.trim()), project = closed.get(s.wh)!; return { ...s, name: s.item.description, unit: s.item.unit, project, wanted: needs.filter((n) => fold(n.name.trim()) === key && n.at.some((x) => x.project_id === project)) }; }).sort((a, b) => b.wanted.length - a.wanted.length || (b.usd ?? 0) - (a.usd ?? 0));
  const grid = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[13px]';
  return (
    <div>
      <PageTitle title={tx('Same material at another site')} sub={tx('Before something is bought, look here: another site may have more of it than it uses.')}>
        {sites.length > 1 && !sp.mr && <form className="flex items-center gap-2" data-nodraft>{sp.v && <input type="hidden" name="v" value={sp.v} />}<select name="p" defaultValue={sp.p ?? ''} aria-label={tx('Project')} className="input !w-56"><option value="">{tx('All projects')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select><button className="btn-ghost">{tx('Show')}</button></form>}
        {sp.mr && <Link href="/app/wms/surplus" className="btn-ghost">{tx('Show every requisition')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Lines another site can cover')} value={home.length} icon={ArrowLeftRight} tone={home.length ? 'gold' : 'ok'} href={url({ v: undefined, line: undefined, id: undefined })} sub={tx('{n} of them in full', { n: home.filter((n) => top(n).spare >= n.qty).length })} />
          <Stat label={tx('Need not be bought')} value={home.length ? money.split(' + ')[0] : '—'} icon={Coins} sub={money.includes(' + ') ? tx('and {m}', { m: money.split(' + ').slice(1).join(' + ') }) : tx('at the price of the requisition or of the stock')} />
          <Stat label={tx('Requests without an answer')} value={wait.length} icon={MessageSquareQuote} tone={wait.length ? 'warn' : 'ok'} href={url({ v: 'asks', line: undefined, id: undefined })} sub={wait.length ? (dayDiff(wait.at(-1)!.asked_at, today) > 0 ? tx('the oldest was asked {n} days ago', { n: dayDiff(wait.at(-1)!.asked_at, today) }) : tx('asked today')) : tx('{n} on their way', { n: open.filter((a) => a.status === 'sent').length })} />
          <Stat label={tx('Left at finished projects')} value={over.size} icon={Boxes} href={url({ v: 'left', line: undefined, id: undefined })} sub={tx('the warehouse may still hold goods')} />
        </StatGrid>
        <div className="card">
          <div className="px-2"><StatusTabs cur={view} href={(k) => url({ v: k === 'needs' ? undefined : k, line: undefined, id: undefined })} tabs={[{ k: 'needs', l: tx('In the same country'), n: home.length, tone: 'gold' }, { k: 'abroad', l: tx('In another country'), n: abroad.length, tone: 'muted' }, { k: 'asks', l: tx('Requests between sites'), n: open.length, tone: wait.length ? 'warn' : 'info' }, { k: 'left', l: tx('Left at finished projects') }]} /></div>
          {view === 'asks' ? (asks.length ? <ul className="divide-y divide-border/60">{[...asks].sort((a, b) => Number(askOpen(b)) - Number(askOpen(a))).slice(0, 100).map((a) => (
            <li key={a.id}><Link href={url({ id: a.id })} scroll={false} className={`${grid} hover:bg-surface-2/50 lg:grid-cols-[minmax(0,1fr)_130px_180px_160px] ${one?.id === a.id ? 'bg-gold/10' : ''}`}>
              <span className="min-w-0"><b className="block truncate font-medium">{a.description}</b><span className="block truncate text-[12px] text-muted">{name(a.from_project_id)} → {name(a.to_project_id)}</span></span><span className="text-end tabular-nums">{nq(a.given_qty ?? a.qty)} {a.unit}</span>
              <span className="hidden text-[12px] text-muted lg:block">{a.needed_on ? tx('needed on {d}', { d: fmtDay(a.needed_on) }) : ''}</span><span className="max-lg:col-span-2 lg:text-end"><Pill tone={ASK_TONE[a.status]}>{ASK_STATUS[a.status]}</Pill></span></Link></li>))}</ul> : <Empty title={tx('No site has asked another one yet')} text={tx('Choose a line in the first tab and ask the site that has the material.')} />)
          : view === 'left' ? (rest.length ? <><p className="px-4 pt-3 text-[12px] text-muted">{tx('{n} materials are still in the warehouses of finished projects. The ones another site needs stand first.', { n: rest.length })}</p><ul className="mt-2 divide-y divide-border/60">{rest.slice(0, 100).map((r) => (
            <li key={r.id} className={`${grid} lg:grid-cols-[minmax(0,1fr)_130px_110px_210px]`}><span className="min-w-0"><b className="block truncate font-medium">{r.name}</b><span className="block truncate text-[12px] text-muted">{[name(r.project), r.issued ? tx('last used on {d}', { d: fmtDay(r.issued) }) : tx('never used')].join(' · ')}</span></span><span className="text-end tabular-nums">{nq(r.qty)} {r.unit}</span>
              <span className="hidden text-end tabular-nums text-muted lg:block">{r.usd ? shortUsd(r.usd) : ''}</span><span className="max-lg:col-span-2 lg:text-end">{r.wanted.length ? <Link href={url({ v: land(r.project) === land(r.wanted[0].project_id) ? undefined : 'abroad', line: r.wanted[0].id })} className="text-gold hover:underline">{tx('{n} open needs', { n: r.wanted.length })} →</Link> : <span className="text-[12px] text-muted">{tx('nobody needs it now')}</span>}</span></li>))}</ul></> : <Empty title={tx('The warehouses of finished projects are empty')} />)
          : rows.length ? <ul className="divide-y divide-border/60">{rows.slice(0, 100).map((n) => { const s = top(n), full = s.spare >= n.qty, soon = n.need_on ? dayDiff(today, n.need_on) : null; return (
            <li key={n.id}><Link href={url({ line: n.id, id: undefined })} scroll={false} className={`${grid} hover:bg-surface-2/50 lg:grid-cols-[minmax(0,1fr)_120px_minmax(0,240px)_170px] ${sel?.id === n.id ? 'bg-gold/10' : ''}`}>
              <span className="min-w-0"><b className="block truncate font-medium">{n.name}</b><span className="block truncate text-[12px] text-muted">{[name(n.project_id), n.mr].join(' · ')}</span></span>
              <span className="text-end tabular-nums">{nq(n.qty)} {n.unit}<span className={`block text-[12px] ${soon !== null && soon < 0 ? 'text-danger' : 'text-muted'}`}>{soon === null ? '' : soon < 0 ? tx('{n} days late', { n: -soon }) : tx('in {n} days', { n: soon })}</span></span>
              <span className="hidden min-w-0 lg:block"><span className="block truncate">{name(s.project_id)}</span><span className="block truncate text-[12px] text-muted">{[land(n.project_id) === land(s.project_id) ? '' : land(s.project_id), tx('{n} to spare', { n: `${nq(s.spare)} ${n.unit}` }), n.at.length > 1 ? tx('{n} sites', { n: n.at.length }) : ''].filter(Boolean).join(' · ')}</span></span>
              <span className="max-lg:col-span-2 lg:text-end"><Pill tone={full ? 'ok' : 'gold'}>{full ? tx('covers all of it') : tx('covers {p}%', { p: Math.floor((s.spare / n.qty) * 100) })}</Pill></span></Link></li>); })}</ul>
          : <Empty title={tx('Nothing to share at the moment')} text={sp.mr ? tx('No other site has the material of this requisition to spare.') : undefined} />}
          {['needs', 'abroad'].includes(view) && rows.length > 100 && <p className="border-t border-border/60 px-4 py-2 text-[12px] text-muted">{tx('The first {n} of {total} are listed.', { n: 100, total: rows.length })}</p>}
          {view === 'left' && rest.length > 100 && <p className="border-t border-border/60 px-4 py-2 text-[12px] text-muted">{tx('The first {n} of {total} are listed.', { n: 100, total: rest.length })}</p>}
        </div>
      </div>
      {sel && <NeedPanel n={sel} />}
      {one && !sel && <AskPanel a={one} />}
    </div>
  );

  function NeedPanel({ n }: { n: Need }) {
    const spots = [...n.at].sort((a, b) => Number(near(n, b)) - Number(near(n, a)) || Math.min(b.spare, n.qty) - Math.min(a.spare, n.qty)), said = asks.filter((a) => a.mr_line_id === n.id);
    return (
      <SidePanel wide title={n.name} sub={`${name(n.project_id)} · ${n.mr}`} close={url({ line: undefined })} actions={<Link href={`/app/requisitions/${n.mr_id}`} className="btn-ghost">{tx('Requisition')}</Link>}>
        <div className="space-y-5">
          <Props rows={[[tx('Still needed'), `${nq(n.qty)} ${n.unit}`], [tx('Needed on'), n.need_on ? fmtDay(n.need_on) : '—'], [tx('Requested by'), people.name(n.who)], ...(n.code ? [[tx('Stock code'), n.code] as [string, string]] : [])]} />
          <Section title={tx('Who has it?')} sub={tx('To spare = in stock, less what that site used in the last 90 days, what it still needs itself and what it promised')} pad={false}><ul className="divide-y divide-border/60">{spots.map((s) => { const v = saved(n, s); return (
            <li key={s.project_id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]"><span className="min-w-0"><b className="block truncate font-medium">{name(s.project_id)}</b><span className="block truncate text-[12px] text-muted">{[house(s.warehouse_id), near(n, s) ? '' : tx('in another country: customs is needed'), s.moved_on ? tx('last movement {d}', { d: fmtDay(s.moved_on) }) : ''].filter(Boolean).join(' · ')}</span></span>
              <span className="shrink-0 text-end tabular-nums"><b className="font-medium">{nq(s.spare)} {n.unit}</b><span className="block text-[12px] text-muted">{v ? tx('saves {a}', { a: `${fmtNum(v.amount, 0)} ${v.cur}` }) : tx('of {n} in stock', { n: nq(s.here) })}</span></span></li>); })}</ul></Section>
          {said.length > 0 && <Section title={tx('Requests between sites')} pad={false}><ul className="divide-y divide-border/60">{said.map((a) => <li key={a.id}><Link href={url({ v: 'asks', line: undefined, id: a.id })} scroll={false} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px] hover:bg-surface-2/50"><span>{name(a.from_project_id)} · {nq(a.given_qty ?? a.qty)} {a.unit}</span><Pill tone={ASK_TONE[a.status]}>{ASK_STATUS[a.status]}</Pill></Link></li>)}</ul></Section>}
          {ask && <Section title={tx('Ask for it')}><form action={askSite} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="line" value={n.id} />
            <div className="sm:col-span-2"><Field label={tx('Which site?')} required><select name="place" className="input">{spots.map((s) => <option key={s.project_id} value={`${s.project_id}|${s.warehouse_id}`}>{name(s.project_id)} · {tx('{n} to spare', { n: `${nq(s.spare)} ${n.unit}` })}</option>)}</select></Field></div>
            <Field label={`${tx('How much?')} (${n.unit})`} required><input name="qty" required inputMode="decimal" defaultValue={numberInput(canGive(n, spots[0]))} className="input" /></Field><Field label={tx('Needed on')}><DateField name="needed_on" min={today} defaultValue={n.need_on && n.need_on > today ? n.need_on : undefined} /></Field>
            <div className="sm:col-span-2"><Field label={tx('Note')}><input name="note" maxLength={500} className="input" /></Field></div><button className="btn-gold sm:col-span-2">{tx('Ask the site')}</button></form></Section>}
        </div></SidePanel>);
  }
  function AskPanel({ a }: { a: Ask }) {
    return (
      <SidePanel wide title={a.description} sub={`${name(a.from_project_id)} → ${name(a.to_project_id)}`} close={url({ id: undefined })} actions={a.transfer_id ? <Link href={`/app/warehouse/project-transfers/${a.transfer_id}`} className="btn-ghost">{tx('Transfer')}</Link> : undefined}>
        <div className="space-y-5">
          <Pill tone={ASK_TONE[a.status]}>{ASK_STATUS[a.status]}</Pill>
          <Props rows={[[tx('Quantity asked for'), `${nq(a.qty)} ${a.unit}`], ...(a.given_qty ? [[tx('Will be given'), `${nq(a.given_qty)} ${a.unit}`] as [string, string]] : []), [tx('Needed on'), a.needed_on ? fmtDay(a.needed_on) : '—'], ...(a.send_on ? [[a.status === 'agreed' ? tx('Leaves on') : tx('Left on'), fmtDay(a.send_on)] as [string, string]] : []), [tx('Who asked'), `${people.name(a.asked_by)} · ${fmtDay(a.asked_at)}`], ...(a.note ? [[tx('Note'), a.note] as [string, string]] : []), ...(a.answered_by ? [[tx('Answered by'), `${people.name(a.answered_by)} · ${fmtDay(a.answered_at)}`] as [string, string]] : []), ...(a.answer ? [[tx('Answer'), a.answer] as [string, string]] : [])]} />
          {give && a.status === 'asked' && <Section title={tx('Can this site give it?')}><form action={answerAsk} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3"><input type="hidden" name="id" value={a.id} /><input type="hidden" name="yes" value="1" />
            <Field label={`${tx('How much?')} (${a.unit})`} required><input name="qty" required inputMode="decimal" defaultValue={numberInput(a.qty)} className="input" /></Field><Field label={tx('Leaves on')} required><DateField name="on" required min={today} defaultValue={today} /></Field><button className="btn-gold">{tx('Yes, we send it')}</button></form>
            <details className="mt-4"><summary className="cursor-pointer select-none text-[13px] text-danger">{tx('No, we need it ourselves')}</summary><form action={answerAsk} className="mt-3 grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]"><input type="hidden" name="id" value={a.id} /><input type="hidden" name="yes" value="0" /><Field label={tx('Reason')} required><input name="note" required maxLength={500} className="input" /></Field><button className="btn-ghost">{tx('Send the answer')}</button></form></details></Section>}
          {give && a.status === 'agreed' && <Section title={tx('The goods leave')} sub={tx('A transfer between the two projects is written and the stock goes down here')}><form action={sendAsk} className="flex flex-wrap items-end gap-3"><input type="hidden" name="id" value={a.id} /><Field label={tx('Date')}><DateField name="on" max={today} defaultValue={today} /></Field><button className="btn-gold">{tx('It leaves now')}</button></form></Section>}
          {ask && ['asked', 'agreed'].includes(a.status) && <form action={cancelAsk}><input type="hidden" name="id" value={a.id} /><ConfirmButton className="text-[13px] text-danger hover:underline" title={tx('Take the request back?')} message={tx('The line can be asked again or bought.')} confirmLabel={tx('Take it back')}>{tx('We do not need it any more')}</ConfirmButton></form>}
        </div></SidePanel>);
  }
}
