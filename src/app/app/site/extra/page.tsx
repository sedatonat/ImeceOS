import Link from 'next/link';
import { CircleCheck, Coins, PenLine, Timer } from 'lucide-react';
import { Empty, Pill, Stat, StatGrid, StatusTabs, type Tone } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { addDays, dayDiff } from '@/lib/claims';
import { loadProjects } from '@/lib/design-server';
import { loadVendors } from '@/lib/completions-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { lateToPass, lateToSign, TICKET_STATUS, type Ticket, type TicketStatus } from '@/lib/site-day';
import { loadCrews, loadTickets, loadTicketSums } from '@/lib/site-day-server';
import { todayIst } from '@/lib/supply-chain-server';
import { tx } from '@/lib/tx';
import { SidePanel } from '@/components/ui';
import { ProjectPick } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import TicketForm from './TicketForm';
import TicketPanel from './TicketPanel';

type SP = { p?: string; tab?: string; id?: string; new?: string; from?: string };
const TONE: Record<TicketStatus, Tone> = { open: 'warn', signed: 'gold', refused: 'danger', passed: 'ok', dropped: 'muted' };
const sums = (list: [string, number][]) => { const m = new Map<string, number>(); for (const [c, n] of list) m.set(c, (m.get(c) ?? 0) + n); return [...m].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${fmtNum(n, 0)} ${c}`).join(' + '); };

/** Work outside the contract: on a ticket the same day, signed the same day, and turned into a change before it is forgotten. */
export default async function ExtraWork({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive(), today = todayIst();
  const [tickets, sum, projects, vendors, rights, { data: price }] = await Promise.all([loadTickets(supabase, sp.p), loadTicketSums(supabase, sp.p), loadProjects(supabase), loadVendors(supabase), loadRights(supabase, 'saha'), supabase.rpc('can_see_price')]);
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ p: sp.p, tab: sp.tab, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/site/extra${x.size ? `?${x}` : ''}`; };
  const of = (...s: TicketStatus[]) => tickets.filter((t) => s.includes(t.status)), open = of('open'), ready = of('signed', 'refused'), passed = of('passed'), tab = sp.tab ?? (open.length || !ready.length ? 'open' : 'price');
  const worth = (t: Ticket) => (sum.get(t.id)?.cost ?? 0) * (t.side === 'client' ? 1 + Number(t.markup_pct) / 100 : 1), done = tickets.filter((t) => t.signed_at && t.work_date >= addDays(today, -90)), sameDay = done.filter((t) => t.signed_at!.slice(0, 10) <= addDays(t.work_date, 1));
  const rows = (tab === 'open' ? open : tab === 'price' ? ready : tab === 'passed' ? passed : tab === 'closed' ? of('dropped') : tickets).sort((a, b) => (tab === 'open' || tab === 'price' ? a.work_date.localeCompare(b.work_date) : b.work_date.localeCompare(a.work_date)) || a.number.localeCompare(b.number));
  const sel = tickets.find((t) => t.id === sp.id) ?? null, create = rights.has('saha.tickets.create'), late = open.filter((t) => lateToSign(t, today)), slow = ready.filter((t) => lateToPass(t, today)), year = passed.filter((t) => t.passed_on?.startsWith(today.slice(0, 4)));
  const from = sp.new && sp.from ? (await supabase.from('ct_instructions').select('id, number, project_id, given_on, given_by, place, instruction').eq('id', sp.from).maybeSingle()).data : null, crews = sp.new && create ? await loadCrews(supabase) : [];
  return (
    <div>
      <PageTitle title={tx('Extra-work tickets')} sub={tx('What is not signed on the same day is rarely paid. Write it, have it signed, pass it on.')}>
        <ProjectPick list={projects.list} cur={sp.p} keep={{ tab: sp.tab }} />
        {create && <Link href={url({ new: '1', id: undefined })} scroll={false} className="btn-gold">{tx('Write a ticket')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Not signed yet')} value={open.length} icon={PenLine} tone={late.length ? 'danger' : open.length ? 'warn' : 'ok'} href={url({ tab: 'open' })} sub={late.length ? tx('{n} are older than a day', { n: late.length }) : tx('nothing is waiting longer than a day')} />
          <Stat label={tx('To price and pass on')} value={ready.length} icon={Coins} tone={slow.length ? 'warn' : undefined} href={url({ tab: 'price' })} sub={slow.length ? tx('{n} wait for more than five days', { n: slow.length }) : tx('signed, or refused with a reason')} />
          <Stat label={tx('Passed on this year')} value={price ? sums(year.filter((t) => t.side === 'client').map((t) => [t.currency, worth(t)])) || '0' : year.length} icon={CircleCheck} tone="ok" href={url({ tab: 'passed' })} sub={tx('{n} tickets became a change', { n: year.length })} />
          <Stat label={tx('Signed by the next day')} value={done.length ? tx('{n}%', { n: Math.round((sameDay.length / done.length) * 100) }) : '—'} icon={Timer} bar={done.length ? { v: sameDay.length, max: done.length, tone: 'ok' } : undefined} sub={tx('last 90 days, {n} signed tickets', { n: done.length })} />
        </StatGrid>
        <StatusTabs cur={tab} href={(k) => url({ tab: k })} tabs={[{ k: 'open', l: tx('Not signed yet'), n: open.length }, { k: 'price', l: tx('To price and pass on'), n: ready.length }, { k: 'passed', l: tx('Part of a change'), n: passed.length }, { k: 'closed', l: tx('Closed without a claim'), n: of('dropped').length }, { k: 'all', l: tx('Everything'), n: tickets.length }]} />
        <section className="rounded-lg border border-border bg-surface">{rows.length ? <ul className="divide-y divide-border/60">{rows.slice(0, 200).map((t) => { const p = projects.of(t.project_id), s = sum.get(t.id), age = dayDiff(t.work_date, today); return (
          <li key={t.id} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[13px] lg:grid-cols-[minmax(0,1fr)_180px_130px_190px] ${sel?.id === t.id ? 'bg-gold/10' : ''}`}>
            <Link href={url({ id: t.id, tab })} scroll={false} className="min-w-0 hover:text-gold"><span className="block truncate font-medium">{t.work.split('\n')[0]}</span><span className="block truncate text-[12px] text-muted">{t.number} · {fmtDay(t.work_date)}{p ? ` · ${p.name}` : ''}</span></Link>
            <span className="hidden min-w-0 truncate text-[12px] text-muted lg:block">{t.side === 'firm' ? vendors.name(t.vendor_id) : t.asked_by ?? ''}</span>
            <span className="hidden text-end tabular-nums lg:block">{price && s && s.priced === s.lines ? `${fmtNum(worth(t), 0)} ${t.currency}` : <span className="text-[12px] text-muted">{t.status === 'open' || !price ? '' : tx('not priced')}</span>}</span>
            <span className="text-end"><Pill tone={lateToSign(t, today) || lateToPass(t, today) ? 'danger' : TONE[t.status]}>{t.status === 'open' && age > 1 ? tx('unsigned for {n} days', { n: age }) : lateToPass(t, today) ? tx('waiting for {n} days', { n: age }) : TICKET_STATUS[t.status]}</Pill></span>
          </li>); })}</ul>
          : <Empty title={tab === 'open' ? tx('Every ticket is signed') : tx('Nothing here')} text={tab === 'open' && create ? tx('Write the next one on the phone, next to the work.') : undefined} />}</section>
      </div>
      {sp.new && create && <SidePanel wide title={tx('Write a ticket')} sub={from ? tx('From the verbal instruction {n}', { n: from.number }) : tx('It can also be written and signed on the phone, without a connection.')} close={url({ new: undefined, from: undefined })}>
        <TicketForm projects={projects.live} vendors={vendors.list} crews={crews} today={today} from={from ?? undefined} t={from ? { project_id: from.project_id, work_date: from.given_on, asked_by: from.given_by, place: from.place, work: from.instruction, side: 'client' } : { project_id: sp.p }} /></SidePanel>}
      {sel && <TicketPanel s={supabase} t={sel} today={today} rights={rights} price={!!price} tone={TONE[sel.status]} project={projects.of(sel.project_id)} projects={projects.live} vendors={vendors} close={url({ id: undefined })} />}
    </div>
  );
}
