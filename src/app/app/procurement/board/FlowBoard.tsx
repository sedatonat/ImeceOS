'use client';
import Link from 'next/link';
import { useMemo, useState, type DragEvent } from 'react';
import { Pill } from '@/components/ui';
import { auctionHref, auctionState, awaitsAward, type AuctionFact } from '@/lib/auction-links';
import { fmtNum } from '@/lib/format';
import { BOARD, buyersOf, FLOW, known, requests, stageName, type Buyer, type Request, type Stage } from '@/lib/procurement';
import { shortDay, shortUsd, type ProjectName, type SupplyLine } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { Drawer, DueBadge, ProjectSelect, useUrlState } from '../../supply-chain/parts';
import { AssignNote, BuyerSelect, useAssign } from '../assign';

const PAGE = 20;

/** Requisitions from approval to order, one column per stage; a card dropped on a buyer goes to that buyer. */
export default function FlowBoard({ lines, projects, canAssign, today, auctions }: { lines: SupplyLine[]; projects: ProjectName[]; canAssign: boolean; today: string; auctions: AuctionFact[] }) {
  const [project, setProject] = useUrlState('project');
  const [who, setWho] = useUrlState('buyer');
  const [more, setMore] = useState<Partial<Record<Stage, number>>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const { assign, busy, note } = useAssign();
  const buyers = useMemo(() => buyersOf(lines), [lines]);
  const names = useMemo(() => new Map(projects.map((p) => [p.job, p.name])), [projects]);
  const inProject = useMemo(() => lines.filter((l) => BOARD.includes(l.station) && (!project || l.job === project)), [lines, project]);
  const shown = useMemo(() => inProject.filter((l) => !who || (who === 'none' ? !l.buyer_id : l.buyer_id === who)), [inProject, who]);
  const auctionOf = useMemo(() => new Map([...auctions].reverse().map((a) => [a.rfq, a])), [auctions]);
  const cards = useMemo(() => requests(shown, auctionOf), [shown, auctionOf]);
  const open = cards.find((c) => c.id === openId), auction = (c?: Request) => (c?.station === 'auction' ? auctionOf.get(c.first.rfq ?? '') : undefined), held = auction(open);
  const holder = (c: Request) => (c.buyers.length ? c.buyers.join(', ') : tx('Unassigned'));
  const drop = (b: Buyer) => canAssign ? {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(b.id); },
    onDragLeave: () => setOver(null),
    onDrop: (e: DragEvent) => { e.preventDefault(); setOver(null); const c = cards.find((x) => x.id === e.dataTransfer.getData('text/plain')); if (c) assign(c.lines.filter((l) => l.buyer_id !== b.id), b); },
  } : {};
  const chip = (id: string, label: string, n: number, extra = {}) => (
    <button key={id || 'all'} type="button" aria-pressed={who === id} onClick={() => setWho(who === id ? '' : id)} {...extra}
      className={`card !rounded-lg px-3 py-1.5 text-[13px] ${who === id ? 'ink' : ''} ${over === id && id ? 'ring-2 ring-gold' : ''}`}>{label} <span className="text-muted">{fmtNum(n, 0)}</span></button>);
  const free = inProject.filter((l) => !l.buyer_id).length;
  return (
    <div>
      <PageTitle title={tx('Flow board')} sub={tx('{a} requisitions, {b} lines, {c}', { a: fmtNum(cards.length, 0), b: fmtNum(shown.length, 0), c: shortUsd(known(shown, (l) => l.usd)) })}>
        <ProjectSelect projects={projects} value={project} onChange={setProject} />
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-[13px] text-muted">{tx('Specialist')}</span>
          {buyers.map((b) => chip(b.id, b.name, inProject.filter((l) => l.buyer_id === b.id).length, drop(b)))}
          {free > 0 && chip('none', tx('Unassigned'), free)}
          {canAssign && <span className="hidden text-[13px] text-muted lg:inline">{tx('Drop a card on a buyer to hand it over.')}</span>}
          <AssignNote note={note} busy={busy} />
        </div>
        <div className="overflow-x-auto pb-4">
          <div className="grid min-w-[1290px] grid-cols-6 gap-3">
            {FLOW.map((s) => {
              const col = cards.filter((c) => c.station === s), n = more[s] ?? PAGE;
              return (
                <section key={s} aria-label={stageName(s)} className="pressed rounded-xl p-2.5">
                  <h2 className="flex items-baseline justify-between px-1 pb-2.5 text-[14px] font-semibold">{stageName(s)}<span className="text-[12px] font-normal text-muted">{tx('{n} requisitions', { n: fmtNum(col.length, 0) })}</span></h2>
                  <ul className="max-h-[640px] space-y-2.5 overflow-y-auto px-0.5 pb-3">
                    {col.slice(0, n).map((c) => (
                      <li key={c.id}>
                        <button type="button" draggable={canAssign} onDragStart={(e) => { e.dataTransfer.setData('text/plain', c.id); e.dataTransfer.effectAllowed = 'move'; }} onClick={() => setOpenId(c.id)} className={`card block w-full p-3 text-start text-[13px] ${canAssign ? 'cursor-grab active:cursor-grabbing' : ''}`}>
                          <span className="block font-medium leading-snug">{c.first.description}{c.lines.length > 1 && <span className="text-muted"> +{c.lines.length - 1}</span>}</span>
                          <span className="mt-0.5 block truncate text-[12px] text-muted">{names.get(c.first.job ?? '') ?? c.first.job}</span>
                          {auction(c) && <span className="mt-2 block"><Pill tone={auctionState(auction(c)!, today).tone}>{auctionState(auction(c)!, today).text}</Pill></span>}
                          <span className="mt-2 flex items-center justify-between gap-2"><DueBadge l={c.first} /><b className="whitespace-nowrap font-medium tabular-nums">{shortUsd(c.usd)}</b></span>
                          <span className="mt-2 block text-[12px] text-muted">{holder(c)}</span>
                        </button>
                      </li>))}
                    {!col.length && <li className="py-8 text-center text-[13px] text-muted">{tx('Nothing waiting here')}</li>}
                    {col.length > n && <li><button type="button" className="btn-ghost w-full" onClick={() => setMore({ ...more, [s]: n + PAGE })}>{tx('Show {n} more', { n: Math.min(PAGE, col.length - n) })}</button></li>}
                  </ul>
                </section>);
            })}
          </div>
        </div>
      </div>
      {open && (
        <Drawer title={open.first.mr} sub={`${stageName(open.station)} · ${names.get(open.first.job ?? '') ?? ''}`} onClose={() => setOpenId(null)}>
          {held && <p className="mb-4 text-[13px] text-muted">{[held.number, held.manager_name, tx('{n} of {m} firms accepted the rules', { n: held.accepted, m: held.firms })].filter(Boolean).join(' · ')}</p>}
          {canAssign && <div className="mb-5"><p className="label">{tx('Specialist')}</p><BuyerSelect buyers={buyers} value={open.lines.every((l) => l.buyer_id === open.lines[0].buyer_id) ? open.lines[0].buyer_id : ''} disabled={busy} onPick={(b) => assign(open.lines.filter((l) => l.buyer_id !== b.id), b)} /><div className="mt-2"><AssignNote note={note} busy={busy} /></div></div>}
          <ul className="divide-y divide-border">
            {open.lines.map((l) => (
              <li key={l.id} className="flex items-start justify-between gap-3 py-3 text-[13px]">
                <span><span className="block font-medium">{l.description}</span><span className="block text-[12px] text-muted">{fmtNum(l.qty)} {l.unit} · {tx('Needed on site')} {shortDay(l.ros)}{l.vendor && ` · ${l.vendor}`}</span></span>
                <span className="flex shrink-0 flex-col items-end gap-1"><DueBadge l={l} /><span className="tabular-nums">{shortUsd(l.usd)}</span></span>
              </li>))}
          </ul>
          <p className="mt-5 flex flex-wrap gap-2">{held && <Link href={auctionHref(held, awaitsAward(held) ? 'odul' : 'ihale')} className="btn-gold">{awaitsAward(held) ? tx('Write the award') : tx('Open the auction')}</Link>}<Link href={`/app/requisitions/${open.first.mr_id}`} className={held ? 'btn-ghost' : 'btn-gold'}>{tx('Open requisition')}</Link></p>
        </Drawer>)}
    </div>
  );
}
