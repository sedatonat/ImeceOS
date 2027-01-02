import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Check, ShieldCheck } from 'lucide-react';
import { engineOf, kindOf } from '@/lib/auction';
import { planTexts, type AuctionBoard, type AuctionRow } from '@/lib/auction-board';
import { rateFn } from '@/lib/cost';
import { fmtDateTimeS, fmtDay, fmtTime } from '@/lib/format';
import { money } from '@/lib/supplier';
import { utcToZoned, zonedToUtc } from '@/lib/tz';
import { sys, tx } from '@/lib/tx';
import { approveAuction } from '../auction-actions';
import AuctionConsole from './AuctionConsole';
import AuctionSetup, { type SetupFirm, type SetupLine } from './AuctionSetup';

type Head = Pick<AuctionRow, 'id' | 'no' | 'number' | 'kind' | 'status' | 'starts_at' | 'ended_at' | 'given_up_at' | 'end_note'>;
/** The first weekday at two o'clock that leaves the firms at least twenty hours. */
function firstStart(zone: string, after: number): { day: string; time: string } {
  for (let n = 0; n < 12; n++) {
    const day = utcToZoned(new Date(after + n * 864e5).toISOString(), zone).slice(0, 10), at = Date.parse(zonedToUtc(`${day}T14:00`, zone)!), week = new Date(`${day}T12:00:00Z`).getUTCDay();
    if (week > 0 && week < 6 && at >= after + 20 * 36e5) return { day, time: '14:00' };
  }
  return { day: '', time: '14:00' };
}
/** How an auction stands, in one word for the list of earlier ones. */
const stateOf = (a: Head) => (a.given_up_at ? tx('Result given up') : a.status === 'ended' ? tx('The auction is over') : a.status === 'cancelled' ? tx('Cancelled') : a.status === 'draft' ? tx('Draft') : a.status === 'waiting' ? tx('Waits for a permission') : a.status === 'scheduled' ? tx('On the calendar') : tx('Running'));

/** The electronic auction inside the RFQ: from the plan to the running auction and its result. */
export default async function AuctionTab({ supabase, r, user, lines: rows, bidders, quotes, shut, sealed, sp }: {
  supabase: SupabaseClient; r: any; user: string; lines: { id: string; item_no: number; description: string; qty: number; unit: string; category_code: string | null; size_info?: string | null }[]; bidders: any[]; quotes: any[]; /** firms whose quote is still in a closed envelope */ shut: Set<string>; sealed: boolean; sp: Record<string, string | undefined>;
}) {
  const base = `/app/rfq/${r.id}?sekme=ihale`, can = (k: string) => supabase.rpc('has_perm', { p_org: r.org_id, p_key: `procurement.auctions.${k}`, p_project: r.project_id });
  const [{ data: list }, { data: change }, { data: start }, { data: giveUp }, { data: award }, { data: prices }] = await Promise.all([
    supabase.from('rfq_auctions').select('id, no, number, kind, status, starts_at, ended_at, given_up_at, end_note').eq('rfq_id', r.id).order('no', { ascending: false }), can('change'), can('start'), can('give_up'), supabase.rpc('has_perm', { p_org: r.org_id, p_key: 'procurement.rfq.change', p_project: r.project_id }), supabase.rpc('can_see_price'),
  ]);
  const all = (list ?? []) as Head[], a = all.find((x) => x.id === sp.ihale) ?? all[0], live = all.find((x) => !['ended', 'cancelled'].includes(x.status));
  if (!prices) return <p className="p-6 text-muted">{tx('The auction shows the prices of the firms. You do not have the right to see prices.')}</p>;
  const { data, error } = a ? await supabase.rpc('rfq_auction_board', { p_id: a.id }) : { data: null, error: null }, board = data as AuctionBoard | null;
  if (error) return <p className="p-6 text-danger">{tx('The auction could not be read. Load the page again.')}</p>;
  const decided = all.some((x) => x.status === 'ended' && !x.given_up_at) && !!board?.items.some((i) => i.winner), fresh = !live && !decided && r.status === 'open', edit = !!change && !!live && (live.status === 'draft' || (['waiting', 'scheduled'].includes(live.status) && sp.duzenle === '1' && !(live.starts_at && Date.parse(live.starts_at) <= Date.now() && live.status === 'scheduled'))) && a?.id === live.id;
  const earlier = all.filter((x) => x.id !== a?.id), others = earlier.length > 0 && (
    <section className="card mx-4 mb-6 px-4 py-3 text-[13px] sm:mx-6"><h2 className="text-[14px] font-semibold">{tx('Other auctions of this RFQ')}</h2><ul className="mt-1 divide-y divide-border/60">{earlier.map((x) => <li key={x.id} className="flex flex-wrap items-baseline gap-x-3 py-1.5"><Link href={`${base}&ihale=${x.id}`} className="code underline">{x.number}</Link><span>{kindOf(x.kind).name}</span><span className="text-muted">{[stateOf(x), x.ended_at ? fmtDay(x.ended_at) : x.starts_at ? fmtDay(x.starts_at) : null, x.end_note].filter(Boolean).join(' · ')}</span></li>)}</ul></section>);

  if (edit || (fresh && (!a || sp.yeni === '1'))) {
    if (!change) return <p className="p-6 text-muted">{r.status === 'open' ? tx('There is no auction for this RFQ. To prepare one you need the right "E-auction: prepare and run".') : tx('There was no auction for this RFQ.')}</p>;
    const rate = await rateFn(supabase), zone = r.time_zone ?? 'Europe/Istanbul', { data: closes } = sealed ? await supabase.rpc('rfq_mail_facts', { p_rfq: r.id }) : { data: null }, opens = (closes as { closes_at: string | null } | null)?.closes_at ?? null;
    const [{ data: people }, { data: cats }, { data: accounts }] = await Promise.all([supabase.rpc('rfq_auction_people', { p_rfq: r.id }), supabase.from('category_codes').select('code, name'), supabase.from('sp_accounts').select('vendor_id').neq('status', 'blocked').in('vendor_id', bidders.map((b) => b.vendor_id))]);
    const group = new Map((cats ?? []).map((c: any) => [c.code, sys(c.name) as string])), plan = edit ? board : null;
    // The same material for several sites makes one lot; otherwise the lots start from the product groups.
    // Two lines with the same name are told apart by their size.
    const same = (name: string) => rows.filter((x) => x.description === name).length > 1;
    const lines: SetupLine[] = rows.map((l) => ({ id: l.id, no: Number(l.item_no), name: same(l.description) && l.size_info ? `${l.description} ${l.size_info}` : l.description, qty: Number(l.qty), unit: l.unit, group: same(l.description) ? l.description : group.get(l.category_code ?? '') ?? null }));
    const firms: SetupFirm[] = bidders.filter((b) => b.status !== 'declined' && b.tech_result !== 'rejected').map((b) => {
      const own = quotes.filter((q) => q.vendor_id === b.vendor_id && q.unit_price !== null), last = new Map<string, any>(); for (const q of own) if (q.round > (last.get(q.rfq_line_id)?.round ?? 0)) last.set(q.rfq_line_id, q);
      return { vendor: b.vendor_id, name: b.vendors?.name ?? '—', currency: [...last.values()].sort((x, y) => y.round - x.round)[0]?.currency ?? null, prices: Object.fromEntries([...last].map(([l, q]) => [l, Number(q.unit_price)])), tech: b.tech_result, quoted: b.status === 'quoted', shut: shut.has(b.vendor_id), people: (accounts ?? []).filter((x) => x.vendor_id === b.vendor_id).length };
    }).sort((x, y) => Number(y.quoted) - Number(x.quoted) || Number(y.shut) - Number(x.shut) || x.name.localeCompare(y.name));
    const begin = plan?.auction.starts_at ? utcToZoned(plan.auction.starts_at, zone).split('T') : null;
    return (
      <><AuctionSetup key={plan?.auction.id ?? 'new'} rfq={r.id} title={r.title} zone={zone} lines={lines} firms={firms} rates={Object.fromEntries([...new Set([...firms.map((f) => f.currency ?? 'TRY'), plan?.auction.currency ?? 'TRY', 'TRY', 'EUR', 'USD', 'GBP'])].map((c) => [c, rate(c)]))} people={(people ?? []) as { id: string; name: string }[]} me={user} plan={plan} tech={!!r.tbe_required} opens={opens}
        start={begin ? { day: begin[0], time: begin[1] } : firstStart(zone, Math.max(Date.now(), opens ? Date.parse(opens) : 0))} mayStart={!!start} known={live?.status === 'scheduled'} />{others}</>);
  }
  if (!a || !board) return <p className="p-6 text-muted">{tx('There was no auction for this RFQ.')}</p>;
  if (a.status === 'draft' || a.status === 'waiting') {
    const p = board.auction, inside = board.firms.filter((f) => f.state === 'in');
    return (
      <div className="space-y-4 text-[13px]"><div className="space-y-4 p-4 pb-0 sm:p-6 sm:pb-0">
        <section className="card ink flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4"><ShieldCheck size={26} aria-hidden className="shrink-0" /><div className="min-w-0 flex-1 basis-64"><h2 className="text-[18px]">{a.status === 'draft' ? tx('The plan of the auction is a draft') : tx('The auction waits for the permission to start')}</h2><p className="text-muted">{a.status === 'draft' ? tx('The buyer is still working on it.') : tx('Asked on {when}. No firm knows of it yet.', { when: `${fmtDay(p.asked_at)} ${fmtTime(p.asked_at)}` })}</p></div>
          {change && <Link href={`${base}&duzenle=1`} className="btn-ghost">{tx('Change the plan')}</Link>}</section>
        <section className="card px-5 py-4"><h2 className="text-[16px]">{kindOf(p.kind).name}</h2><p className="text-muted">{kindOf(p.kind).text}</p>
          <ul className="mt-3 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">{[p.starts_at ? tx('Starts on {when}', { when: fmtDateTimeS(p.starts_at) }) : tx('No start yet'), ...planTexts(p, engineOf(p.kind)), tx('Auction manager: {name}', { name: board.manager ?? '—' }), tx('The result is binding. There is no negotiation afterwards.')].map((t) => <li key={t} className="flex items-start gap-2"><Check size={15} aria-hidden className="mt-0.5 shrink-0 text-ok" />{t}</li>)}</ul>
          <p className="mt-3 border-t border-border/60 pt-3"><b className="font-medium">{tx('Firms in the auction ({n})', { n: inside.length })}:</b> {inside.map((f) => `${f.name}${f.first && board.items.length === 1 && f.first[board.items[0].id] ? ` (${money(f.first[board.items[0].id], f.currency, 0)})` : ''}`).join(', ')}</p>
          {a.status === 'waiting' && start && (
            <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-border/60 pt-4"><form action={approveAuction}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="rfq_id" value={r.id} /><input type="hidden" name="yes" value="1" /><button className="btn-gold min-h-[46px]">{tx('Allow it and tell {n} firms', { n: inside.length })}</button></form>
              <form action={approveAuction} className="flex min-w-0 flex-1 basis-72 flex-wrap gap-2" data-nodraft><input type="hidden" name="id" value={a.id} /><input type="hidden" name="rfq_id" value={r.id} /><input name="note" required minLength={3} maxLength={500} placeholder={tx('What should be changed?')} aria-label={tx('Reason')} className="input min-w-0 flex-1 basis-48" /><button className="btn-ghost">{tx('Send back')}</button></form></div>)}
        </section></div>{others}</div>);
  }
  return (
    <><AuctionConsole key={a.id} first={board} rfq={r.id} lines={rows.map((l) => ({ id: l.id, name: l.description, qty: Number(l.qty), unit: l.unit }))} may={{ change: !!change, giveUp: !!giveUp, award: !!award }} base={base} again={fresh && !!change} />{others}</>);
}
