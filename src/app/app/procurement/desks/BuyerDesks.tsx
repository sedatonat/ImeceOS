'use client';
import Link from 'next/link';
import { Gavel, Hourglass, MessageSquare } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Empty } from '@/components/ui';
import type { DeskJob } from '@/lib/auction-links';
import { fmtNum } from '@/lib/format';
import { balance, BOARD, buyersOf, known, type Buyer } from '@/lib/procurement';
import { L, tx } from '@/lib/tx';
import { shortUsd, STATION, type ProjectName, type Station, type SupplyLine } from '@/lib/supply-chain';
import { PageTitle } from '../../supply-chain/PageTitle';
import { DataTable, Drawer, DueBadge, lineCols, LineDrawer, ProjectSelect, useLines, useUrlState } from '../../supply-chain/parts';
import { AssignNote, BuyerSelect, useAssign } from '../assign';

const JOB: Partial<Record<Station, string>> = L({
  mr_approval: 'Remind the approver', mr_approved: 'Send out for quotes', rfq: 'Close the quotes', po_approval: 'Speed up order approval', ordered: 'Call the vendor', shipped: 'Confirm the arrival',
});
const STAGES: Station[] = [...BOARD, 'shipped'];
const ICON = { auction: Gavel, unread: MessageSquare, silent: Hourglass };

/** Ticks of today's jobs; kept in this browser only and gone the next day. */
function useTicks(today: string) {
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => { try { const s = JSON.parse(localStorage.getItem('desk-ticks') ?? 'null'); if (s?.day === today) setDone(s.ids); } catch { /* private window */ } }, [today]);
  const toggle = (id: string) => setDone((d) => { const ids = d.includes(id) ? d.filter((x) => x !== id) : [...d, id]; try { localStorage.setItem('desk-ticks', JSON.stringify({ day: today, ids })); } catch { /* private window */ } return ids; });
  return { done, toggle };
}

/** One desk per buyer: load, what is late, the first five jobs of the day, and a suggestion that evens out the load. */
export default function BuyerDesks({ lines, projects, today, canAssign, asked }: { lines: SupplyLine[]; projects: ProjectName[]; today: string; canAssign: boolean; /** auctions, messages and unanswered invitations per buyer */ asked: Record<string, (DeskJob & { job: string | null })[]> }) {
  const [project, setProject] = useUrlState('project');
  const { name, urgent, open, setOpen } = useLines(lines, projects);
  const { done, toggle } = useTicks(today);
  const { assign, busy, note } = useAssign();
  const [list, setList] = useState<'move' | 'free' | null>(null);
  const [to, setTo] = useState<Buyer | null>(null);
  const buyers = useMemo(() => buyersOf(lines), [lines]);
  const work = useMemo(() => urgent.filter((l) => STAGES.includes(l.station) && (!project || l.job === project)), [urgent, project]);
  const desks = buyers.map((b) => { const own = work.filter((l) => l.buyer_id === b.id); return { b, own, firms: (asked[b.id] ?? []).filter((j) => !project || j.job === project), late: own.filter((l) => l.late).length, risk: own.filter((l) => l.risk).length }; });
  const max = Math.max(1, ...desks.map((d) => d.own.length)), free = work.filter((l) => !l.buyer_id), plan = useMemo(() => balance(work, buyers), [work, buyers]);
  const c = lineCols(name);
  const legend = (cls: string, text: string) => <span className="flex items-center gap-1.5"><i aria-hidden className={`h-2 w-3.5 rounded-sm ${cls}`} />{text}</span>;
  return (
    <div>
      <PageTitle title={tx('Buyer desks')} sub={tx('{a} open lines, {b} of them with nobody', { a: fmtNum(work.length, 0), b: fmtNum(free.length, 0) })}><ProjectSelect projects={projects} value={project} onChange={setProject} /></PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        <AssignNote note={note} busy={busy} />
        {!desks.length && <Empty title={tx('No line has a buyer yet')} />}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
          {desks.map(({ b, own, firms, late, risk }) => {
            const first = own.filter((l) => l.late || l.risk).filter((l, i, a) => a.findIndex((x) => x.mr_id === l.mr_id) === i).slice(0, 5);
            return (
              <section key={b.id} className="card" aria-label={b.name}>
                <div className="p-4">
                  <div className="flex items-start justify-between"><h2 className="text-[18px] font-semibold">{b.name}</h2><p className="text-end"><span className="block text-[24px] font-semibold leading-none tabular-nums">{fmtNum(own.length, 0)}</span><span className="text-[12px] text-muted">{tx('lines')}</span></p></div>
                  <div aria-hidden className="track mt-3 flex h-4 overflow-hidden rounded-md">
                    <span className="bg-danger" style={{ width: `${(late / max) * 100}%` }} /><span className="bg-gold" style={{ width: `${(risk / max) * 100}%` }} /><span className="bg-muted/50" style={{ width: `${((own.length - late - risk) / max) * 100}%` }} />
                  </div>
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">{legend('bg-danger', tx('{n} overdue', { n: fmtNum(late, 0) }))}{legend('bg-gold', tx('{n} will not make it', { n: fmtNum(risk, 0) }))}<span>{shortUsd(known(own, (l) => l.usd))}</span></p>
                </div>
                <h3 className="border-t border-border px-4 pt-3 text-[14px] font-semibold">{tx('First jobs of today')}</h3>
                <ul className="divide-y divide-border">
                  {first.map((l) => { const ok = done.includes(l.id); return (
                    <li key={l.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                      <input type="checkbox" checked={ok} onChange={() => toggle(l.id)} aria-label={tx('Done: {a}', { a: l.description })} className="h-[18px] w-[18px] shrink-0 accent-gold" />
                      <button type="button" onClick={() => setOpen(l)} className={`min-w-0 flex-1 text-start ${ok ? 'line-through opacity-50' : ''}`}><span className="block font-medium">{JOB[l.station]}</span><span className="block truncate text-[12px] text-muted">{l.description}, {name(l.job)}</span></button>
                      <DueBadge l={l} />
                    </li>); })}
                  {!first.length && <li className="px-4 py-6 text-center text-[13px] text-muted">{tx('Nothing urgent')}</li>}
                </ul>
                {firms.length > 0 && <>
                  <h3 className="border-t border-border px-4 pt-3 text-[14px] font-semibold">{tx('Firms and auctions')}</h3>
                  <ul className="divide-y divide-border">{firms.slice(0, 4).map((j) => { const Icon = ICON[j.kind]; return (
                    <li key={j.id}><Link href={j.href} className="flex items-center gap-3 px-4 py-2.5 text-[13px] hover:bg-surface-2/60"><Icon size={16} aria-hidden className={`shrink-0 ${j.urgent ? 'text-gold' : 'text-muted'}`} /><span className="min-w-0 flex-1"><span className="block font-medium">{j.text}</span><span className="block truncate text-[12px] text-muted">{j.title}</span></span></Link></li>); })}</ul>
                  {firms.length > 4 && <p className="px-4 pb-3 text-[12px]"><Link href="/app/rfq?f_status=open" className="text-gold hover:underline">{tx('+{n} more', { n: firms.length - 4 })}</Link></p>}
                </>}
                <dl className="grid grid-cols-[minmax(0,1fr)_40%_32px] items-center gap-x-3 gap-y-1.5 border-t border-border p-4 text-[13px]">
                  {STAGES.map((s) => { const n = own.filter((l) => l.station === s).length; return <div key={s} className="contents"><dt className="text-muted">{STATION[s]}</dt><dd aria-hidden className="track h-2 overflow-hidden rounded-full"><span className="block h-full rounded-full bg-ink" style={{ width: `${own.length ? (n / own.length) * 100 : 0}%` }} /></dd><dd className="text-end tabular-nums">{n}</dd></div>; })}
                </dl>
              </section>);
          })}
        </div>
        {desks.length > 0 && <p className="text-[12px] text-muted">{tx('Ticks stay on this device and start again every day.')}</p>}
        {(plan || free.length > 0) && (
          <div className="grid gap-5 lg:grid-cols-2">
            {plan && (
              <section className="card ink flex flex-wrap items-center gap-4 p-5">
                <div className="min-w-[240px] flex-1"><h2 className="text-[16px] font-semibold">{tx('Even out the load')}</h2><p className="mt-1 text-[13px]">{tx('{a} holds {n} lines that will not make it, {b} holds {m}. Handing over {k} lines that are not ordered yet would even this out.', { a: plan.from.name, n: plan.a, b: plan.to.name, m: plan.b, k: plan.move.length })}</p></div>
                <button type="button" className="btn-gold" onClick={() => setList('move')}>{tx('See the {n} lines', { n: plan.move.length })}</button>
              </section>)}
            {free.length > 0 && (
              <section className="card flex flex-wrap items-center gap-4 p-5">
                <div className="min-w-[240px] flex-1"><h2 className="text-[16px] font-semibold">{tx('{n} lines have no buyer', { n: free.length })}</h2><p className="mt-1 text-[13px] text-muted">{tx('{n} of them are overdue or will not make it.', { n: free.filter((l) => l.late || l.risk).length })}</p></div>
                <button type="button" className="btn-ghost" onClick={() => setList('free')}>{tx('See the {n} lines', { n: free.length })}</button>
              </section>)}
          </div>)}
      </div>
      {open && <LineDrawer l={open} today={today} project={name(open.job)} onClose={() => setOpen(null)} />}
      {list === 'move' && plan && !open && (
        <Drawer title={tx('Even out the load')} sub={`${plan.from.name} → ${plan.to.name}`} onClose={() => setList(null)}>
          {canAssign && <button type="button" disabled={busy} className="btn-gold mb-4" onClick={() => assign(plan.move, plan.to, () => setList(null))}>{tx('Hand {n} lines to {name}', { n: plan.move.length, name: plan.to.name })}</button>}
          <DataTable label={tx('Lines to hand over')} rows={plan.move} cols={[c.item, c.stage, c.state]} maxH="" />
        </Drawer>)}
      {list === 'free' && !open && (
        <Drawer title={tx('Lines without a buyer')} sub={tx('most urgent first')} onClose={() => setList(null)}>
          {canAssign && <div className="mb-4"><p className="label">{tx('Give all of them to')}</p><div className="flex gap-2"><BuyerSelect buyers={buyers} value={to?.id} disabled={busy} onPick={setTo} /><button type="button" className="btn-gold shrink-0" disabled={busy || !to} onClick={() => to && assign(free, to, () => setList(null))}>{tx('Hand over')}</button></div></div>}
          <DataTable label={tx('Lines without a buyer')} rows={free} cols={[c.item, c.stage, c.state]} onOpen={setOpen} maxH="" />
        </Drawer>)}
    </div>
  );
}
