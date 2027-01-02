'use client';
import { Fragment, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Check, Clock, LayoutGrid, MessageSquare, Plus, Table2, TriangleAlert, X } from 'lucide-react';
import { Pill } from '@/components/ui';
import { fmtDay, fmtNum, fmtTime } from '@/lib/format';
import { ACTS, asked, COUNTS, gone, groups, lastMove, reached, standingOf, STEPS, type Board, type BoardFirm, type BoardLine, type Offer, type Standing } from '@/lib/invite-board';
import { createClient } from '@/lib/supabase/client';
import { money } from '@/lib/supplier';
import { sys, tx } from '@/lib/tx';
import { setBidderPassive } from '../actions';
import { inviteFirms, keepChoice, remindFirms } from '../invite-actions';

const at = (v: string | null) => (v ? `${fmtDay(v)} ${fmtTime(v)}` : '—');

export const Dots = ({ f }: { f: BoardFirm }) => {
  const n = reached(f), typed = f.status === 'quoted' && !f.quoted_at && !f.sent_at, on = (i: number) => (typed ? i === 5 : i < n), red = !f.sample && (f.mail === 'bounced' || (f.mail === 'failed' && f.mail_error !== 'off')) && n === 1;
  return (
    <span role="img" aria-label={n ? STEPS[n - 1] : tx('Not invited yet')} className="inline-flex items-center">
      {STEPS.map((s, i) => <Fragment key={s}>{i > 0 && <i aria-hidden className={`h-[3px] w-[13px] ${on(i) && !typed ? 'bg-side' : 'bg-border'}`} />}<i title={`${i + 1}. ${s}`} className={`h-[13px] w-[13px] rounded-full border-2 ${on(i) ? (red ? 'border-danger bg-danger' : 'border-side bg-side') : 'border-border bg-surface'}`} /></Fragment>)}
    </span>);
};
export const Word = ({ s }: { s: Standing }) => (s.tone === 'dark' ? <span className="ink inline-block whitespace-nowrap rounded-full bg-side px-2.5 py-0.5 text-[11px] font-medium text-ink">{s.text}</span> : <Pill tone={s.tone} dot={false}>{s.text}</Pill>);

/** Who was invited, who opened it, who takes part, who has quoted. The figures come in by themselves while the page is open. */
export default function InviteTable({ rfq, start, lines, offers, candidates, view: first, open, may, base, least, prices }: {
  rfq: string; start: Board; lines: BoardLine[]; offers: [string, number[]][]; candidates: Offer[]; view: 'table' | 'item'; open: boolean; may: boolean; base: string; /** fewest firms an order needs */ least: number; prices: string;
}) {
  const router = useRouter(), [board, setBoard] = useState(start), [only, setOnly] = useState<string | null>(null), [view, setView] = useState(first), [, keep] = useTransition(), opened = useRef(false);
  useEffect(() => setBoard(start), [start]);
  useEffect(() => {
    let busy = false;
    const pull = async () => {
      if (busy || document.visibilityState !== 'visible') return;
      busy = true;
      try {
        const db = createClient(), { data } = await db.rpc('rfq_board', { p_rfq: rfq }), b = data as Board | null;
        if (!b) return;
        setBoard(b);
        // The closing hour has passed: closed envelopes are opened now and not only when the clock of the database comes by.
        if (b.closes_at && Date.parse(b.closes_at) <= Date.parse(b.now) && !b.sealed && b.firms.some((f) => f.closed) && !opened.current) { opened.current = true; await db.rpc('rfq_open_now', { p_rfq: rfq }); router.refresh(); }
      } finally { busy = false; }
    };
    const t = setInterval(pull, 10000), seen = () => void pull();
    document.addEventListener('visibilitychange', seen);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); };
  }, [rfq, router]);

  const now = Date.parse(board.now), sells = useMemo(() => new Map(offers), [offers]), test = COUNTS.find((c) => c.key === only), rows = board.firms.filter((f) => !test || test.is(f));
  const whole = Math.max(1, board.firms.filter(asked).length), to = (f: { vendor: string }, part = '') => `${base}&firma=${f.vendor}${part}`;
  const what = (v: string) => { const n = sells.get(v) ?? []; return n.length === 0 ? '—' : n.length === lines.length ? tx('All {n} line items', { n: lines.length }) : `${n.length} / ${lines.length}: ${lines.filter((l) => n.includes(l.no)).slice(0, 3).map((l) => l.item).join(', ')}${n.length > 3 ? '…' : ''}`; };

  function Todo({ f, s }: { f: BoardFirm; s: Standing }) {
    const cls = 'btn-ghost whitespace-nowrap px-3 py-1 text-[12px]';
    if (!s.act) return null;
    if (s.act === 'quote') return <Link href={`${prices}#v-${f.vendor}`} className={cls}>{ACTS.quote}</Link>;
    if (s.act === 'write' || s.act === 'address' || s.act === 'reason') return <Link href={to(f, s.act === 'write' ? '&yer=yazisma' : s.act === 'address' ? '&yer=kisiler' : '')} scroll={false} className={cls}>{s.act === 'address' && !f.people ? tx('Add an e-mail address') : ACTS[s.act]}</Link>;
    if (!may) return null;
    const ids = <><input type="hidden" name="rfq_id" value={rfq} /><input type="hidden" name="vendor_id" value={f.vendor} /></>;
    if (s.act === 'remind') return Math.max(Date.parse(f.sent_at ?? '') || 0, f.reminded_at ? Date.parse(f.reminded_at) : 0) > now - 36e5 ? (f.reminded_at && Date.parse(f.reminded_at) > now - 36e5 ? <span className="inline-flex items-center gap-1 whitespace-nowrap text-[12px] text-ok"><Check size={14} aria-hidden />{tx('Reminded')}</span> : null) : <form action={remindFirms}>{ids}<button className={cls}>{ACTS.remind}</button></form>;
    if (s.act === 'back') return <form action={setBidderPassive}>{ids}<input type="hidden" name="on" value="0" /><button className={cls}>{ACTS.back}</button></form>;
    return <form action={inviteFirms}>{ids}<button className={cls}>{ACTS.invite}</button></form>;
  }
  const Name = ({ f }: { f: BoardFirm }) => (
    <><Link href={to(f)} scroll={false} className="font-medium hover:underline">{f.name}</Link>
      {f.unread > 0 && <Link href={to(f, '&yer=yazisma')} scroll={false} title={tx('{n} new messages', { n: f.unread })} className="ms-2 inline-flex items-center gap-1 rounded-full bg-gold/15 px-1.5 text-[11px] font-semibold text-gold"><MessageSquare size={11} aria-hidden />{f.unread}</Link>}
      <span className="block text-[12px] text-muted">{[f.city, f.standing === 'candidate' ? tx('Candidate') : null].filter(Boolean).join(' · ') || ' '}</span></>);
  const State = ({ f, s }: { f: BoardFirm; s: Standing }) => <><Word s={s} />{(s.sub || (f.total != null && !gone(f))) && <span className="mt-0.5 block text-[12px] text-muted">{[f.total != null && !gone(f) ? money(f.total, f.currency) : null, s.sub].filter(Boolean).join(' · ')}</span>}</>;
  const Last = ({ f }: { f: BoardFirm }) => (f.inside ? <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-ok"><i aria-hidden className="h-2 w-2 rounded-full bg-ok" />{tx('On the page now')}</span> : <span className="whitespace-nowrap">{at(lastMove(f))}</span>);

  return (
    <>
      <section className="card grid grid-cols-2 overflow-hidden sm:grid-cols-4" aria-label={tx('From the invitation to the quote')}>
        {COUNTS.map((c, i) => { const n = board.firms.filter(c.is).length; return (
          <button key={c.key} type="button" aria-pressed={only === c.key} onClick={() => setOnly(only === c.key ? null : c.key)} className={`relative block px-5 pb-[18px] pt-3.5 text-start hover:bg-surface-2 ${i % 2 ? 'border-s border-border' : ''} ${i === 2 ? 'sm:border-s sm:border-border' : ''} ${i > 1 ? 'max-sm:border-t max-sm:border-border' : ''} ${only === c.key ? 'bg-surface-2' : ''}`}>
            <b className="block text-[30px] font-semibold leading-none tabular-nums tracking-tight">{n}</b><span className="mt-1 block text-muted">{tx(c.label)}</span><i aria-hidden className={`absolute bottom-0 start-0 h-[5px] transition-all ${only === c.key ? 'bg-gold' : 'bg-side'}`} style={{ width: `${Math.min(100, (n / whole) * 100)}%` }} />
          </button>); })}
      </section>

      <section className={view === 'table' ? 'card overflow-hidden' : 'space-y-3.5'}>
        <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${view === 'table' ? 'px-4 pb-2 pt-3.5' : 'px-0.5'}`}>
          <h2 className="text-[15px]">{view === 'table' ? tx('Firms') : tx('Firms of each item')}{test && <button type="button" onClick={() => setOnly(null)} className="ms-2 inline-flex items-center gap-1 rounded-full border border-border px-2 text-[12px] font-normal text-muted">{tx(test.label)}<X size={12} aria-hidden /></button>}</h2>
          {view === 'table' && <ol className="me-auto flex flex-wrap gap-x-3.5 gap-y-0.5 text-[12px] text-muted">{STEPS.map((s, i) => <li key={s}>{i + 1}. {s}</li>)}</ol>}
          <div className="seg ms-auto" role="group" aria-label={tx('View')}>{([['table', tx('By firm'), Table2], ['item', tx('By item'), LayoutGrid]] as const).map(([k, l, I]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => { setView(k); keep(() => keepChoice('rfq.invite_view', k)); }} className={`inline-flex items-center gap-1.5 whitespace-nowrap ${view === k ? 'on' : ''}`}><I size={14} aria-hidden />{l}</button>)}</div>
        </div>
        {view === 'table' ? (
          rows.length === 0 ? <p className="px-4 pb-5 pt-2 text-muted">{board.firms.length ? tx('No firm here yet.') : tx('Nobody is on the list yet. Invite all firms with the button above.')}</p> : <>
            <div className="hidden overflow-x-auto md:block"><table className="tbl w-full">
              <thead><tr><th>{tx('Firm')}</th><th>{tx('Sells')}</th><th>{tx('Step')}</th><th>{tx('Status')}</th><th>{tx('Last move')}</th><th /></tr></thead>
              <tbody>{rows.map((f) => { const s = standingOf(f, board, open); return (
                <tr key={f.vendor} onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button,input')) router.push(to(f), { scroll: false }); }} className={`cursor-pointer ${gone(f) ? 'text-muted' : ''}`}>
                  <td className="min-w-[150px]"><Name f={f} /></td><td className="max-w-[280px] text-[12px] text-muted">{what(f.vendor)}</td><td className="whitespace-nowrap"><Dots f={f} /></td><td><State f={f} s={s} /></td><td><Last f={f} /></td><td className="text-end"><div className="flex justify-end"><Todo f={f} s={s} /></div></td>
                </tr>); })}</tbody></table></div>
            <ul className="divide-y divide-border/70 border-t border-border/70 md:hidden">{rows.map((f) => { const s = standingOf(f, board, open); return (
              <li key={f.vendor} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 px-4 py-3"><div className="min-w-0"><Name f={f} /></div><div className="flex justify-end"><Todo f={f} s={s} /></div><div><State f={f} s={s} /></div><div className="text-end text-[12px] text-muted"><Dots f={f} /><span className="mt-1 block"><Last f={f} /></span></div></li>); })}</ul></>
        ) : <ByItem board={board} lines={lines} sells={sells} candidates={candidates} only={test?.is} open={open} to={to} least={least} />}
      </section>
    </>
  );
}

const CHIP = { dark: 'ink bg-side text-ink', ok: 'bg-ok/15 text-ok', warn: 'bg-warn/15 text-warn', danger: 'bg-danger/15 text-danger', gold: 'bg-gold/15 text-gold', muted: 'border border-border text-muted' } as const;
/** One card for each group of items: how many firms take part, and is that enough? */
function ByItem({ board, lines, sells, candidates, only, open, to, least }: { board: Board; lines: BoardLine[]; sells: Map<string, number[]>; candidates: Offer[]; only?: (f: BoardFirm) => boolean; open: boolean; to: (f: { vendor: string }) => string; least: number }) {
  const by = new Map(board.firms.map((f) => [f.vendor, f])), cand = new Map(candidates.map((c) => [c.vendor_id, c])), all = new Map([...sells].filter(([v]) => by.has(v) || cand.has(v))), list = groups(lines, all);
  const apart = board.firms.filter((f) => !sells.has(f.vendor) && (!only || only(f))), rank = (f: BoardFirm) => (gone(f) ? 9 : 6 - reached(f));
  const Chip = ({ f }: { f: BoardFirm }) => { const s = standingOf(f, board, open), I = gone(f) ? X : s.tone === 'danger' ? TriangleAlert : s.tone === 'dark' || s.tone === 'ok' ? Check : Clock; return <Link href={to(f)} scroll={false} title={[s.text, s.sub].filter(Boolean).join(' · ')} className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-2.5 text-[13px] hover:brightness-95 ${CHIP[s.tone]} ${gone(f) ? 'line-through' : ''}`}><I size={13} aria-hidden />{f.name}</Link>; };
  return (
    <>
      <p className="flex flex-wrap gap-x-4 gap-y-1 px-0.5 text-[12px] text-muted">{([['dark', Check, tx('Gave a quote')], ['ok', Check, tx('Takes part')], ['muted', Clock, tx('No answer yet')], ['danger', TriangleAlert, tx('The mail did not arrive')], ['muted', X, tx('Does not take part')]] as const).map(([t, I, l]) => <span key={l} className="inline-flex items-center gap-1.5"><span className={`grid h-5 w-5 place-items-center rounded ${CHIP[t]}`}><I size={12} aria-hidden /></span>{l}</span>)}</p>
      {list.map((g) => {
        const firms = g.firms.map((v) => by.get(v)).filter((f): f is BoardFirm => !!f).filter((f) => !only || only(f)).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)), part = firms.filter((f) => !gone(f) && reached(f) >= 5).length, called = firms.filter(asked).length, more = only ? [] : g.firms.map((v) => cand.get(v)).filter((c): c is Offer => !!c && !by.has(c.vendor_id));
        const one = g.lines.length === 1, top = Math.max(least + 1, called, 4);
        return (
          <section key={g.key} className="card grid items-center gap-x-6 gap-y-3 px-5 py-4 lg:grid-cols-[230px_210px_minmax(0,1fr)]">
            <div className="min-w-0"><h3 className="text-[15px] font-semibold leading-snug">{one ? g.lines[0].item : g.lines[0].category ? sys(g.lines[0].category) : tx('{n} line items', { n: g.lines.length })}</h3><p className="line-clamp-2 text-[12px] text-muted">{one ? `${fmtNum(g.lines[0].qty, 3)} ${g.lines[0].unit}` : `${g.lines[0].category ? `${tx('{n} line items', { n: g.lines.length })}: ` : ''}${[...new Set(g.lines.map((l) => l.item))].join(', ')}`}</p></div>
            <div><p><b className="text-[20px] font-semibold tabular-nums">{part}</b> {tx('take part, {n} invited', { n: called })}</p>
              <div className="relative my-1.5 h-[7px] overflow-visible rounded-full bg-surface-2 shadow-[var(--in)]"><i aria-hidden className={`block h-full rounded-full ${part >= least ? 'bg-side' : 'bg-warn'}`} style={{ width: `${Math.min(100, (part / top) * 100)}%` }} /><i aria-hidden className="absolute -top-[3px] h-[13px] w-[2px] bg-ink" style={{ insetInlineStart: `${(least / top) * 100}%` }} /></div>
              <p className={`text-[12px] ${part >= least ? 'text-muted' : 'text-warn'}`}>{part >= least ? tx('Enough: at least {n} are needed', { n: least }) : tx('At least {n} firms are needed', { n: least })}</p></div>
            <div className="flex flex-wrap gap-2">{firms.map((f) => <Chip key={f.vendor} f={f} />)}{more.slice(0, 12).map((c) => <a key={c.vendor_id} href="#adaylar" className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-dashed border-muted/60 px-2.5 text-[13px] text-muted hover:text-ink"><Plus size={13} aria-hidden />{c.name}</a>)}{more.length > 12 && <a href="#adaylar" className="self-center text-[12px] text-muted underline">{tx('{n} more candidates', { n: more.length - 12 })}</a>}{!firms.length && !more.length && <span className="text-muted">{tx('No firm sells this. Add one below.')}</span>}</div>
          </section>); })}
      {apart.length > 0 && <section className="card flex flex-wrap items-center gap-2 px-5 py-4"><h3 className="me-3 text-[14px]">{tx('Added by hand')}</h3>{apart.map((f) => <Chip key={f.vendor} f={f} />)}</section>}
    </>
  );
}
