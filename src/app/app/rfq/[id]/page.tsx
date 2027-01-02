import { canWrite } from '@/lib/rights';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { loadProjects } from '@/lib/design-server';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import Tabs from '@/components/Tabs';
import SampleMark from '@/components/SampleMark';
import { Bar, Pill, Ring, StatusPill, Stepper, StatusMark, Select, type Step, May } from '@/components/ui';
import { requireActive, displayName } from '@/lib/session';
import { fmtDate, fmtDateTime, fmtNum, fmtMoney, pctText, amountInput } from '@/lib/format';
import { RFQ_TYPE, RFQ_STATUS, TECH_RESULT } from '@/lib/grids';
import { agreementFromAward, updateRfq, addRfqLine, saveQuotes, saveAwards, createPoFromAward, addMessage, cancelRfq, setRfqStatus, setRfqRules, addRfqMember, removeRfqMember, unlockCriteria, saveRfqTerms, updateRfqLine } from '../actions';
import RfqTerms from '@/components/RfqTerms';
import LineFields from '@/components/LineFields';
import { RFQ_LINE_EXTRA } from '@/lib/line-fields';
import { procLookups } from '@/lib/lookups';
import CoiBox from './CoiBox';
import AwardDecisions from './AwardDecisions';
import AuctionAward, { type Won } from './AuctionAward';
import { rankBids, SPREAD_WARN_PCT } from '@/lib/bid-eval';
import { tx, L, sys } from '@/lib/tx';
import BidEval from './BidEval';
import RoundsBox from './RoundsBox';
import InviteBoard from './InviteBoard';
import RfqFiles from './RfqFiles';
import RfqMessages from './RfqMessages';
import AuctionTab from './AuctionTab';
import QaRoom, { CATS, catLabel } from './QaRoom';
import TenderBox from './TenderBox';
import LessonsPanel from '@/components/LessonsPanel';
import { rateFn } from '@/lib/cost';
import { numberInput } from '@/lib/number';
import { fetchAll } from '@/lib/fetch-all';
import type { Board } from '@/lib/invite-board';
import TechBoard from './TechBoard';
import { Gavel } from 'lucide-react';

/** Tabs that became a part of another one: links to them still arrive. */
const MOVED: Record<string, string> = { kalem: 'ana', eval: 'tablo' };

const CANCEL: [string, string][] = L([['BA', 'Covered by a blanket agreement'], ['DUP', 'Duplicate'], ['SCOPE', 'Scope changed / need no longer exists'], ['NOBID', 'Not enough quotes received'], ['BUDGET', 'Over budget'], ['OTHER', 'Other']]);

export default async function RfqDetail(props: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user } = await requireActive();
  const may = await canWrite(supabase, ['rfq_members', 'rfq_vendors', 'rfq_lines', 'rfq_quotes', 'rfq_messages', 'procurement.ba.create']);
  const { data: ordered } = searchParams.sekme === 'odul' ? await supabase.from('po').select('id, number, vendor_id, po_lines!inner(id)').eq('rfq_id', params.id).not('status', 'in', '(declined,cancelled)').order('number') : { data: [] as { id: string; number: string; vendor_id: string }[] };
  const { data: agreed } = searchParams.sekme === 'odul' ? await supabase.from('ba').select('id, number, vendor_id').eq('rfq_id', params.id).neq('status', 'declined') : { data: [] as { id: string; number: string; vendor_id: string }[] };
  const { data: r } = await supabase.from('rfq_r').select('*, mr(id, number, title), voyages(id, name), shipments(id, scn)').eq('id', params.id).maybeSingle();
  if (!r) notFound();
  const asked = searchParams.sekme ?? 'ana', tab = MOVED[asked] ?? asked;
  const lk = tab === 'ana' || tab === 'teklif' ? await procLookups(supabase) : null;
  const [{ data: divs }, { data: coms }] = tab === 'ana' ? await Promise.all([supabase.from('divisions').select('code, name').order('code'), supabase.from('commodity_codes').select('code, name').eq('is_active', true).order('code')]) : [{ data: null }, { data: null }];
  const [{ data: sealed }, { data: auctions }] = await Promise.all([supabase.rpc('rfq_is_sealed', { p_rfq: params.id }), supabase.from('rfq_auctions').select('id, status, kind, number').eq('rfq_id', params.id).order('no', { ascending: false })]);
  const [{ data: bidders }, { data: lines }, { data: quotes }, { data: awards }, { data: msgs }, { data: people }, { data: cats }, { data: invites }] = await Promise.all([
    supabase.from('rfq_vendors_r').select('*, vendors(id, name, status, category_codes, email, sample)').eq('rfq_id', r.id).order('invited_at').order('vendor_id'),
    supabase.from('rfq_lines').select('*').eq('rfq_id', r.id).order('item_no'),
    fetchAll(() => supabase.from('rfq_quotes').select('*').eq('rfq_id', r.id)),
    supabase.from('rfq_awards').select('*, rfq_lines!inner(rfq_id)').eq('rfq_lines.rfq_id', r.id),
    fetchAll(() => supabase.from('rfq_messages').select('*').eq('rfq_id', r.id).order('created_at')),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active'),
    supabase.from('category_codes').select('code, name').order('code'),
    supabase.from('rfq_invites').select('id, vendor_id, quoted_at').eq('rfq_id', r.id).order('vendor_id'),
  ]);
  // Which requisition, and which site, asked for a line: a request can carry the lines of several sites (0167)
  const wanted = tab === 'ana' ? (lines ?? []).map((l) => l.mr_line_id).filter(Boolean) : [], [{ data: from }, places] = wanted.length ? await Promise.all([supabase.from('mr_lines').select('id, mr(id, number, project_id)').in('id', wanted), loadProjects(supabase)]) : [{ data: [] as any[] }, null];
  const asker = (id?: string | null) => { const m = (from ?? []).find((x: any) => x.id === id) as any; return m?.mr ? { id: m.mr.id as string, number: m.mr.number as string, site: places?.of(m.mr.project_id)?.name ?? '' } : null; };
  const { data: members } = await supabase.from('rfq_members').select('*').eq('rfq_id', r.id).order('added_at').order('user_id').order('role');
  const ROLES: [string, string][] = [['originator', tx('Additional RFQ owner')], ['tech_admin', tx('Technical evaluator')], ['viewer', tx('Observer (sees bid tab)')]];
  const aw = awards ?? [];
  const B = bidders ?? [];
  const active = B.filter((b) => b.status !== 'declined');
  const quoted = active.filter((b) => b.status === 'quoted');
  // A closed envelope is a quote too, only its price cannot be read yet: it waits for the technical result of its firm, or for the closing hour.
  const invite = new Map((invites ?? []).map((i) => [i.vendor_id as string, i])), shut = new Set<string>(active.filter((b) => b.status !== 'quoted' && invite.get(b.vendor_id)?.quoted_at).map((b) => b.vendor_id));
  const answered = quoted.length + shut.size, judged = active.filter((b) => b.status === 'quoted' || (shut.has(b.vendor_id) && !sealed));
  const evaluated = judged.filter((b) => b.tech_result && b.tech_result !== 'pending'), unread = judged.filter((b) => shut.has(b.vendor_id) && (!b.tech_result || b.tech_result === 'pending')).length;
  const maxRound = Math.max(1, ...(quotes ?? []).map((q) => q.round));
  const latest = (lid: string, vid: string) => (quotes ?? []).filter((q) => q.rfq_line_id === lid && q.vendor_id === vid).sort((a, b) => b.round - a.round)[0];
  const competition = r.rfq_type === 'sole_source' || r.rfq_type === 'client_nominated' ? 0 : Math.min(answered, 3) / 3;
  const completeness = answered ? evaluated.length / answered : 0;
  const score = Math.round(100 * (0.6 * competition + 0.4 * completeness));
  // The first price of a line, where a later round or an auction changed it.
  const firstPrice = (lid: string, vid: string) => { const q = (quotes ?? []).filter((x) => x.rfq_line_id === lid && x.vendor_id === vid && x.unit_price !== null).sort((a, b) => a.round - b.round)[0], now = latest(lid, vid); return q && now?.unit_price != null && Number(q.unit_price) !== Number(now.unit_price) ? q : null; };
  const vendorTotal = (vid: string) => (lines ?? []).reduce((a, l) => a + Number(latest(l.id, vid)?.unit_price ?? 0) * Number(l.qty), 0);
  const who = (id?: string | null) => { const p = (people ?? []).find((x) => x.id === id); return p ? displayName(p) : '—'; };
  const open = r.status === 'open';
  const dLeft = r.due_date ? Math.ceil((new Date(r.due_date).getTime() - Date.now()) / 864e5) : null;
  const awarded = aw.length > 0;
  const life: Step[] = [
    { label: tx('Items'), sub: tx('{a} items', { a: lines?.length ?? 0 }), state: (lines?.length ?? 0) > 0 ? 'done' : 'current' },
    { label: tx('Invitation'), sub: tx('{length} bidders', { length: active.length }), state: active.length >= 3 ? 'done' : active.length ? 'current' : 'todo' },
    { label: tx('Collecting quotes'), sub: tx('{length}/{length2} quotes', { length: answered, length2: active.length }), state: r.status === 'cancelled' ? 'bad' : answered && answered >= active.length ? 'done' : answered ? 'current' : 'todo' },
    { label: tx('Technical eval.'), sub: answered ? `${evaluated.length}/${answered}` : undefined, state: evaluated.length && (awarded || evaluated.length >= answered) ? 'done' : evaluated.length ? 'current' : 'todo' },
    { label: tx('Award'), sub: awarded ? tx('{length} items', { length: aw.length }) : undefined, state: awarded ? 'done' : 'todo' },
    { label: tx('PO · closing'), state: r.status === 'closed' ? 'done' : r.status === 'awarded' ? 'current' : 'todo' },
  ];

  // Bid tab compares bidders in TRY: quotes in other currencies are converted at the latest rate (0 = no rate, not compared).
  const rate = tab === 'tablo' || tab === 'odul' ? await rateFn(supabase) : () => 1;
  const ccyOf = (vid: string) => quoted.find((b: any) => b.vendor_id === vid)?.currency ?? 'TRY';
  const inTry = (amount: number, vid: string) => amount * rate(ccyOf(vid));
  const tryTotal = (vid: string) => inTry(vendorTotal(vid), vid);
  // W3-16: rank and % gap among technically acceptable quotes, compared in TRY.
  const ranked = rankBids(quoted.filter((b: any) => b.tech_result !== 'rejected').map((b: any) => ({ vendor_id: b.vendor_id, total: tryTotal(b.vendor_id) })));
  const rankOf = (vid: string) => ranked.rows.find((x) => x.vendor_id === vid);
  // W3-05 criteria lock: who may unlock.
  const sale = auctions?.find((a) => a.kind === 'sale' && a.status !== 'cancelled');
  // What an auction has decided is not awarded by hand.
  const won = (tab === 'odul' || tab === 'tablo' ? (await supabase.rpc('rfq_auction_won', { p_rfq: r.id })).data ?? [] : []) as Won[], decided = new Map(won.map((w) => [w.rfq_line_id, w.vendor_id])), byHand = (lines ?? []).filter((l) => !decided.has(l.id));
  // The firms that were invited in writing can be written to.
  const { data: board } = tab === 'iletisim' ? await supabase.rpc('rfq_board', { p_rfq: r.id }) : { data: null }, talks = ((board as Board | null)?.firms ?? []).filter((f) => f.sent_at).map((f) => ({ id: f.vendor, name: f.name, unread: f.unread }));
  const { data: org } = tab === 'ana' && r.criteria_locked_at ? await supabase.rpc('current_org') : { data: null };
  const { data: canUnlock } = org ? await supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.bid_eval.unlock' }) : { data: false };

  return (
    <div>
      <PageHead title={r.title} back={{ href: '/app/rfq', label: tx('RFQs') }}
        status={<><StatusMark s={r.status} label={RFQ_STATUS.find(([k]) => k === r.status)?.[1]} />{B.some((b: any) => b.vendors?.sample) && <SampleMark />}<span title={tx('Live RFQ success score: competition (at least 3 quotes) 60% + technical evaluation completeness 40%')} className="inline-flex items-center gap-1.5 text-[12px] text-muted"><Ring value={score} size={30} stroke={4} tone={score >= 80 ? 'ok' : score >= 50 ? 'warn' : 'danger'} label={score} />{tx('score')}</span></>}
        cells={[['RFQ', <span key="n" className="code">{r.number}</span>], [tx('Type'), RFQ_TYPE.find(([k]) => k === r.rfq_type)?.[1]], r.voyages ? [tx('Voyage'), <Link key="v" href={`/app/shipments/voyages/${r.voyages.id}?sekme=maliyet`} className="text-gold hover:underline">{r.voyages.name}</Link>] : r.shipments ? [tx('Shipment'), <Link key="s" href={`/app/shipments/${r.shipments.id}?sekme=maliyet`} className="text-gold hover:underline">{r.shipments.scn}</Link>] : [tx('Requisition'), r.mr?.number ?? '—'], [tx('Deadline'), r.due_date ? fmtDate(r.due_date) : '—'], [tx('Budget'), r.budget ? <span key="b" className="num">{fmtMoney(r.budget)} TRY</span> : '—']]}
        meta={<><span className="code text-ink">{r.number}</span><span>{RFQ_TYPE.find(([k]) => k === r.rfq_type)?.[1]}</span>{r.mr && <Link href={`/app/requisitions/${r.mr.id}`} className="text-gold hover:underline">{r.mr.number}</Link>}{(r.voyages || r.shipments) && <Link href={r.voyages ? `/app/shipments/voyages/${r.voyages.id}?sekme=maliyet` : `/app/shipments/${r.shipments.id}?sekme=maliyet`} className="text-gold hover:underline">{r.voyages ? tx('Voyage {no}', { no: r.voyages.name }) : tx('Shipment {no}', { no: r.shipments.scn })}</Link>}{r.due_date && <span className={open && dLeft !== null && dLeft < 0 ? 'text-danger' : ''}>{tx('Due date {a}{b}', { a: fmtDate(r.due_date), b: open && dLeft !== null ? ` · ${dLeft < 0 ? tx('{a} days past', { a: -dLeft }) : tx('{dLeft} days left', { dLeft })}` : '' })}</span>}{r.budget ? <span>{tx('Budget {a} TRY', { a: fmtMoney(r.budget) })}</span> : null}</>}>
        {open && !auctions?.length && quoted.length > 1 && tab !== 'ihale' && <Link href={`/app/rfq/${r.id}?sekme=ihale`} className="btn-ghost"><Gavel size={15} aria-hidden />{tx('Go on as an e-auction')}</Link>}
        {r.status === 'awarded' && <form action={setRfqStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="closed" /><button className="btn-ghost">{tx('Close')}</button></form>}
      </PageHead>
      <div className="border-b border-border px-4 py-4 sm:px-6"><Stepper steps={life} /></div>
      <Tabs base={`/app/rfq/${r.id}`} cur={tab === 'teklif' ? 'teklifci' : tab} tabs={[
        ['ana', tx('Main and items ({n})', { n: lines?.length ?? 0 })], ['teklifci', tx('Invitation ({n})', { n: active.length })], ['iletisim', tx('Communications ({n})', { n: msgs?.length ?? 0 })], ['teknik', tx('Technical evaluation')], ['tablo', tx('Commercial evaluation')],
        ...(open || auctions?.length ? [['ihale', auctions?.some((a) => a.status === 'live' || a.status === 'between') ? <span key="on" className="inline-flex items-center gap-1.5"><i aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-gold" />{tx('Live auction')}</span> : tx('E-auction')] as [string, React.ReactNode]] : []),
        ['odul', tx('Award and PO')]]} />
      {tab === 'ana' && <div className="px-4 pt-4 empty:hidden sm:px-6"><LessonsPanel kind="rfq" id={r.id} /></div>}

      {tab === 'ana' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <div className="min-w-0 space-y-4 lg:col-span-2">
          <form action={updateRfq} className="card grid content-start gap-3 p-4 sm:grid-cols-2">
            <input type="hidden" name="id" value={r.id} />
            <div className="sm:col-span-2"><label className="label">{tx('Title')}</label><input name="title" defaultValue={r.title} className="input" /></div>
            <div><label className="label">{tx('Type')}</label><select name="rfq_type" defaultValue={r.rfq_type} className="input">{RFQ_TYPE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <div><label className="label">{tx('Category')}</label><Select name="category_code" defaultValue={r.category_code ?? ''} className="input"><option value="">—</option>{(cats ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} · {sys(c.name)}</option>)}</Select></div>
            <div><label className="label">{tx('Buyer')}</label><Select name="buyer" defaultValue={r.buyer ?? ''} className="input"><option value="">—</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</Select></div>
            <div><label className="label">{tx('Budget (TRY)')}</label><input inputMode="decimal" name="budget" defaultValue={amountInput(r.budget, 6)} className="input" /></div>
            <div className="sm:col-span-2"><label className="label">{tx('Evaluation criteria')}{r.criteria_locked_at && <span className="ms-2"><Pill tone="warn">{tx('Criteria locked (first quote: {a})', { a: fmtDate(r.criteria_locked_at) })}</Pill></span>}</label><textarea name="eval_criteria" defaultValue={r.eval_criteria ?? ''} rows={2} readOnly={!!r.criteria_locked_at} placeholder={tx('e.g. price 70%, delivery 20%, technical 10%')} className="input" /></div>
            <div className="sm:col-span-2"><button className="btn-gold">{tx('Save')}</button></div>
          </form>
            <section id="kalemler" className="card scroll-mt-4 p-4">
            <h2 className="mb-2 text-[15px]">{tx('Items ({a})', { a: lines?.length ?? 0 })}</h2>
              <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>#</th><th>{tx('Item description')}</th><th className="text-end">{tx('Qty')}</th><th>{tx('Unit')}</th><th>{tx('MR item')}</th></tr></thead>
                <tbody>{(lines ?? []).map((l) => <tr key={l.id}><td className="font-mono">{fmtNum(l.item_no, 0)}</td><td>{l.description}{l.size_info && <span className="block text-[12px] text-muted">{l.size_info}</span>}
                  {open && lk && <details><summary className="cursor-pointer text-[11px] text-gold">{tx('Edit line fields')}</summary><May write={may('rfq_lines')}><form action={updateRfqLine} className="mt-2 grid gap-2 sm:grid-cols-3"><input type="hidden" name="id" value={l.id} /><input type="hidden" name="rfq_id" value={r.id} /><LineFields fields={RFQ_LINE_EXTRA} lk={lk} row={l} id={'rl' + l.id} /><button className="btn-ghost !py-1 sm:col-span-3">{tx('Save')}</button></form></May></details>}
                </td><td className="text-end">{fmtNum(l.qty, 3)}</td><td>{l.unit}</td><td className="text-[11px] text-muted">{asker(l.mr_line_id) ? <><Link href={`/app/requisitions/${asker(l.mr_line_id)!.id}`} className="whitespace-nowrap text-gold hover:underline">{asker(l.mr_line_id)!.number}</Link><span className="block">{asker(l.mr_line_id)!.site}</span></> : l.mr_line_id ? tx('linked') : tx('free item')}</td></tr>)}</tbody></table></div>
              {open && <May write={may('rfq_lines')} hide><form action={addRfqLine} className="mt-3 grid gap-2 sm:grid-cols-6"><input type="hidden" name="rfq_id" value={r.id} /><input name="item_no" placeholder="#" className="input" /><input name="description" required placeholder={tx('Item description')} className="input sm:col-span-3" /><input name="qty" required placeholder={tx('Qty')} className="input" /><input name="unit" defaultValue="EA" className="input" /><button className="btn-ghost sm:col-span-6 sm:w-32">{tx('+ Item')}</button></form></May>}
            </section>
          </div>
          <section className="card space-y-3 p-4 text-sm">
            <form action={setRfqRules} className="space-y-2 border-b border-border pb-3">
              <input type="hidden" name="id" value={r.id} /><p className="kicker">{tx('RFQ rules')}</p>
              <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="tbe_required" defaultChecked={r.tbe_required} />{' '}{tx('A vendor whose technical evaluation is not complete cannot have prices entered')}</label>
              <label className="flex items-center gap-2 text-[12px]">{tx('Quantity tolerance (vs MR) %')}<input inputMode="decimal" name="qty_tolerance_pct" defaultValue={amountInput(r.qty_tolerance_pct ?? 0, 6)} className="input !w-16 !py-0.5" /></label>
              <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="nda_required" defaultChecked={!!r.nda_required} />{' '}{tx('NDA required')}<span className="text-muted">{tx('(only vendors with a valid NDA can be invited)')}</span></label>
              <button className="btn-ghost !py-1 text-[12px]">{tx('Save rules')}</button>
            </form>
            {r.criteria_locked_at && (
              <div className="space-y-2 border-b border-border pb-3">
                <p className="kicker">{tx('Criteria locked (first quote: {a})', { a: fmtDate(r.criteria_locked_at) })}</p>
                <p className="text-[11px] text-muted">{tx('Evaluation criteria, the technical evaluation rule and the weights cannot be changed after the first quote.')}</p>
                {canUnlock && <form action={unlockCriteria} className="flex gap-1"><input type="hidden" name="id" value={r.id} /><input name="reason" required minLength={10} placeholder={tx('Unlock reason')} className="input !py-1 text-[12px]" /><button className="btn-ghost !py-1 text-[12px]">{tx('Unlock')}</button></form>}
              </div>
            )}
            <div className="space-y-1 border-b border-border pb-3"><p className="kicker">{tx('RFQ team')}</p>
              <p className="text-[11px] text-muted">{tx('Site engineer, design, deputy, budget owner… Several owners and evaluators so vendor correspondence stays inside the RFQ instead of e-mail.')}</p>
              {(members ?? []).map((m) => <div key={m.user_id + m.role} className="flex items-center gap-2 text-[12px]"><span className="flex-1">{displayName((people ?? []).find((p) => p.id === m.user_id) ?? { email: m.user_id } as any)}</span><span className="text-muted">{ROLES.find((x) => x[0] === m.role)?.[1]}</span><May write={may('rfq_members')}><form action={removeRfqMember}><input type="hidden" name="rfq_id" value={r.id} /><input type="hidden" name="user_id" value={m.user_id} /><input type="hidden" name="role" value={m.role} /><button className="text-danger">✕</button></form></May></div>)}
              <May write={may('rfq_members')} hide><form action={addRfqMember} className="flex gap-1"><input type="hidden" name="rfq_id" value={r.id} /><select name="user_id" className="input !py-1 text-[12px]">{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select><select name="role" className="input !w-36 !py-1 text-[12px]">{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><button className="btn-ghost !py-1 text-[12px]">+</button></form></May>
            </div>
            <p className="kicker">{tx('Summary')}</p>
            <p>{tx('Invited {length} · quoted {length2} · technically evaluated {length3}', { length: active.length, length2: quoted.length, length3: evaluated.length })}</p>
            <p>{tx('Quote round: {maxRound}', { maxRound })}</p>
            {r.status === 'cancelled' && <p className="text-danger">{tx('Cancelled: {cancel_code} · {cancel_reason}', { cancel_code: r.cancel_code, cancel_reason: r.cancel_reason })}</p>}
            {open && (
              <form action={cancelRfq} className="space-y-2 border-t border-border pt-3">
                <p className="kicker">{tx('Cancel it')}</p>
                <select name="cancel_code" className="input"><option value="">{tx('Reason code')}</option>{CANCEL.map(([k, l]) => <option key={k} value={k}>{k} · {l}</option>)}</select>
                <input name="cancel_reason" placeholder={tx('Description (required)')} className="input" />
                <button className="btn-danger">{tx('Cancel RFQ')}</button>
              </form>
            )}
          </section>
        </div>
      )}

      {tab === 'ana' && lk && (
        <form action={saveRfqTerms} className="card m-4 mt-0 grid gap-3 p-4 sm:mx-6 sm:grid-cols-3">
          <input type="hidden" name="id" value={r.id} />
          <p className="text-[14px] font-semibold sm:col-span-full">{tx('RFQ terms')}{' '}</p>
          <fieldset disabled={!open} className="contents"><RfqTerms lk={lk} divisions={divs ?? []} commodities={coms ?? []} r={r} /></fieldset>
          {open && <div className="flex justify-end sm:col-span-full"><button className="btn-gold">{tx('Save terms')}</button></div>}
        </form>
      )}
      {tab === 'ana' && <TenderBox supabase={supabase} rfqId={r.id} />}
      {sealed && ['teklif', 'tablo', 'odul'].includes(tab) && <p className="mx-4 mt-4 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn sm:mx-6">{tx('Sealed bid: prices are hidden until the bid closure. A recorded quote cannot be seen or changed before then.')}</p>}

      {tab === 'teklifci' && <InviteBoard supabase={supabase} r={r} lines={(lines ?? []) as any} sp={searchParams} />}

      {open && unread > 0 && r.tbe_required && ['teklif', 'tablo', 'odul'].includes(tab) && (
        <p className="card mx-4 mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-[13px] sm:mx-6 sm:mt-6"><span className="min-w-0 flex-1 basis-72">{tx('Closed envelopes: {n}. Each waits for the technical evaluation of its firm.', { n: unread })}</span><Link href={`/app/rfq/${r.id}?sekme=teknik`} className="btn-ghost">{tx('To the technical evaluation')}</Link></p>)}
      {tab === 'teklif' && (
        <div className="px-4 pt-4 sm:px-6 sm:pt-6"><Link href={`/app/rfq/${r.id}?sekme=teklifci`} className="text-[13px] text-gold hover:underline">{tx('Back to the invitation')}</Link><h2 className="mt-2 text-[18px]">{tx('Enter the quote of a firm')}</h2><p className="text-[13px] text-muted">{tx('For quotes that came by e-mail, by phone or on paper. A firm that signs in types its own quote, and nothing has to be entered here.')}</p></div>)}
      {tab === 'teklif' && (
        <div className="space-y-4 p-4 sm:p-6">
          {active.map((b: any) => (
            <May key={b.vendor_id} write={may('rfq_quotes')}><form key={b.vendor_id} id={'v-' + b.vendor_id} action={saveQuotes} className="card scroll-mt-4 overflow-x-auto p-4">
              <input type="hidden" name="rfq_id" value={r.id} /><input type="hidden" name="vendor_id" value={b.vendor_id} />
              <div className="flex flex-wrap items-end gap-2">
                <p className="me-auto font-medium">{b.vendors?.name} {shut.has(b.vendor_id) && <Pill tone="info">{tx('Closed envelope')}</Pill>} {b.tech_result === 'rejected' && <span className="text-danger">{tx('· technically rejected')}</span>}{r.tbe_required && (!b.tech_result || b.tech_result === 'pending') && <span className="text-warn">{' '}{tx('· technical evaluation missing, price cannot be entered')}</span>}<span className="ms-2 text-[11px] text-muted">{tx('filled: {a}%', { a: (lines ?? []).length ? Math.round(((lines ?? []).filter((l) => latest(l.id, b.vendor_id)?.unit_price !== undefined && latest(l.id, b.vendor_id)?.unit_price !== null).length / (lines ?? []).length) * 100) : 0 })}</span></p>
                <label className="text-[11px] text-muted">{tx('Round')}<input inputMode="numeric" name="round" defaultValue={numberInput(maxRound)} className="input !w-14 !py-1" /></label>
                <label className="text-[11px] text-muted">{tx('Ccy')}<Select name="currency" defaultValue={b.currency ?? 'TRY'} className="input !w-20 !py-1">{(lk?.currencies ?? ['TRY', 'USD', 'EUR']).map((c) => <option key={c}>{c}</option>)}</Select></label>
                <label className="text-[11px] text-muted">{tx('Delivery (days)')}<input inputMode="numeric" name="lead_days" defaultValue={numberInput(b.lead_days)} className="input !w-20 !py-1" /></label>
                <label className="text-[11px] text-muted">{tx('Payment terms')}<input name="payment_terms" defaultValue={b.payment_terms ?? ''} className="input !w-36 !py-1" /></label>
                <label className="text-[11px] text-muted">{tx('Delivery terms')}<input name="delivery_terms" defaultValue={b.delivery_terms ?? ''} className="input !w-28 !py-1" /></label>
                <label className="text-[11px] text-muted">{tx('Validity')}<DateField name="validity_date" defaultValue={b.validity_date ?? ''} className="input !w-36 !py-1" /></label>
              </div>
              <table className="tbl mt-2"><thead><tr><th>#</th><th>{tx('Item description')}</th><th className="text-end">{tx('Qty')}</th><th className="text-end">{tx('Unit price')}</th><th>{tx('Free of charge')}</th><th>{tx('Non-compliant')}</th><th>{tx('Note')}</th></tr></thead>
                <tbody>{(lines ?? []).map((l) => { const q = latest(l.id, b.vendor_id); return (
                  <tr key={l.id}><td className="font-mono">{fmtNum(l.item_no, 0)}</td><td>{l.description}</td><td className="text-end">{fmtNum(l.qty, 3)} {l.unit}</td>
                    <td className="text-end"><input inputMode="decimal" name={'p_' + l.id} defaultValue={amountInput(q?.unit_price, 6)} placeholder={tx('blank = no quote')} className="input !w-28 !py-1" /></td><td className="text-center"><input type="checkbox" name={'free_' + l.id} defaultChecked={q?.unit_price === 0} /></td><td className="text-center"><input type="checkbox" name={'nc_' + l.id} defaultChecked={q ? !q.compliant : false} /></td><td><input name={'r_' + l.id} defaultValue={q?.remarks ?? ''} className="input !py-1" /></td></tr>); })}</tbody></table>
              <button className="btn-gold mt-2">{tx('Save quote')}</button>
            </form></May>
          ))}
          {!active.length && <p className="text-sm text-muted">{tx('Invite bidders first.')}</p>}
        </div>
      )}

      {(tab === 'teknik' || tab === 'tablo') && <CoiBox supabase={supabase} rfqId={r.id} userId={user.id} bidders={judged.map((b: any) => ({ vendor_id: b.vendor_id, name: b.vendors?.name ?? '—' }))} />}
      {tab === 'ihale' && <AuctionTab supabase={supabase} r={r} user={user.id} lines={(lines ?? []) as any} bidders={B} quotes={quotes ?? []} shut={shut} sealed={!!sealed} sp={searchParams} />}
      {tab === 'teknik' && <TechBoard supabase={supabase} rfq={r.id} may={may('rfq_vendors')} later={!!sealed && shut.size > 0} firms={judged.map((b: any) => ({ vendor: b.vendor_id, name: b.vendors?.name ?? '—', result: b.tech_result, notes: b.tech_notes, invite: invite.get(b.vendor_id)?.id ?? null, shut: shut.has(b.vendor_id) }))} />}

      {tab === 'tablo' && (
        <section className="card m-4 sm:m-6 overflow-x-auto p-4">
          <p className="kicker">{tx('Quote comparison table (bid tab) · last round prices · lowest acceptable quote in green · compared in TRY at the latest rate')}</p>
          {won.length > 0 && <p className="mt-2 text-[13px]"><Pill tone="gold">{tx('E-auction')}</Pill> {tx('The last prices come from the auction {no}.', { no: won[0].number })} <Link href={`/app/rfq/${r.id}?sekme=ihale`} className="underline">{tx('Open the auction')}</Link></p>}
          <table className="tbl mt-2"><thead><tr><th>#</th><th>{tx('Item description')}</th><th className="text-end">{tx('Qty')}</th>{quoted.map((b: any) => <th key={b.vendor_id} className="text-end">{b.vendors?.name}<span className="block text-[10px] font-normal normal-case">{tx('{currency} · {a} days · {b}', { currency: b.currency, a: b.lead_days ?? '?', b: TECH_RESULT.find(([k]) => k === (b.tech_result ?? 'pending'))?.[1] })}</span></th>)}</tr></thead>
            <tbody>{(lines ?? []).map((l) => {
              const okQ = quoted.filter((b: any) => b.tech_result !== 'rejected').map((b: any) => latest(l.id, b.vendor_id)).filter((q) => q && q.compliant && q.unit_price !== null) as any[];
              const conv = (q: any) => inTry(Number(q.unit_price), q.vendor_id);
              const okT = okQ.map(conv).filter((x) => x > 0);
              const min = okT.length ? Math.min(...okT) : null;
              return <tr key={l.id}><td className="font-mono">{fmtNum(l.item_no, 0)}</td><td>{l.description}</td><td className="text-end">{fmtNum(l.qty, 3)} {l.unit}</td>
                {quoted.map((b: any) => { const q = latest(l.id, b.vendor_id); const best = q && min !== null && conv(q) === min && q.compliant && b.tech_result !== 'rejected';
                  return <td key={b.vendor_id} className={`text-end ${best ? 'bg-ok/15 text-ok' : ''} ${q && !q.compliant ? 'text-danger' : ''}`}>{q ? `${fmtMoney(q.unit_price, 4)}` : '—'}{q && firstPrice(l.id, b.vendor_id) && <span className="block text-[11px] text-muted">{tx('first {a}', { a: `${fmtMoney(firstPrice(l.id, b.vendor_id)!.unit_price, 4)}${(firstPrice(l.id, b.vendor_id)!.currency ?? b.currency) === b.currency ? '' : ` ${firstPrice(l.id, b.vendor_id)!.currency}`}` })}</span>}{q?.remarks ? <span className="block text-[10px] text-muted">{q.remarks}</span> : null}</td>; })}</tr>;
            })}
              <tr className="font-medium"><td /><td>{tx('Total')}</td><td />{quoted.map((b: any) => { const t = tryTotal(b.vendor_id); const own = vendorTotal(b.vendor_id); const ok = quoted.filter((x: any) => x.tech_result !== 'rejected').map((x: any) => tryTotal(x.vendor_id)).filter((x) => x > 0); const lo = ok.length ? Math.min(...ok) : 0; const hi = ok.length ? Math.max(...ok) : 1; return (
                <td key={b.vendor_id} className="text-end"><span className="block tabular-nums">{fmtMoney(own)} {b.currency ?? 'TRY'}</span>{(b.currency ?? 'TRY') !== 'TRY' && <span className="block text-[11px] text-muted tabular-nums">{t > 0 ? `≈ ${fmtMoney(t)} TRY` : tx('no exchange rate')}</span>}{t > 0 && <span className="mt-1 block"><Bar value={t - lo + hi * 0.05} max={hi - lo + hi * 0.05} tone={t === lo && b.tech_result !== 'rejected' ? 'ok' : 'muted'} h={4} /></span>}{t === lo && t > 0 && b.tech_result !== 'rejected' && <span className="mt-1 inline-block"><Pill tone="ok">{tx('lowest')}</Pill></span>}</td>); })}</tr>
              {quoted.some((b: any) => (lines ?? []).some((l) => firstPrice(l.id, b.vendor_id))) && <tr className="text-[12px]"><td /><td>{tx('First price')}</td><td />{quoted.map((b: any) => {
                const own = vendorTotal(b.vendor_id), same = (lines ?? []).every((l) => (firstPrice(l.id, b.vendor_id)?.currency ?? b.currency) === b.currency), was = (lines ?? []).reduce((a, l) => a + Number(firstPrice(l.id, b.vendor_id)?.unit_price ?? latest(l.id, b.vendor_id)?.unit_price ?? 0) * Number(l.qty), 0), cut = was > 0 ? (1 - own / was) * 100 : 0;
                return <td key={b.vendor_id} className="text-end tabular-nums">{!same ? '—' : Math.abs(was - own) < 0.005 ? <span className="text-muted">{tx('unchanged')}</span> : <>{fmtMoney(was)}<span className={`block ${cut > 0 ? 'text-ok' : 'text-danger'}`}>{cut > 0 ? tx('{p} lower', { p: pctText(fmtNum(cut, 1)) }) : tx('{p} higher', { p: pctText(fmtNum(-cut, 1)) })}</span></>}</td>; })}</tr>}
              <tr className="text-[12px]"><td /><td>{tx('Rank')}</td><td />{quoted.map((b: any) => <td key={b.vendor_id} className="text-end tabular-nums">{rankOf(b.vendor_id)?.rank ?? '—'}</td>)}</tr>
              <tr className="text-[12px] text-muted"><td /><td>{tx('Gap to best %')}</td><td />{quoted.map((b: any) => { const x = rankOf(b.vendor_id); return <td key={b.vendor_id} className="text-end tabular-nums">{x?.diffPct == null ? '—' : x.diffPct === 0 ? fmtNum(0) : `+${fmtNum(x.diffPct, 1)}`}</td>; })}</tr>
              {r.budget ? <tr className="text-[12px] text-muted"><td /><td>{tx('Difference vs budget')}</td><td />{quoted.map((b: any) => <td key={b.vendor_id} className="text-end">{tryTotal(b.vendor_id) > 0 ? pctText(fmtNum(((r.budget - tryTotal(b.vendor_id)) / r.budget) * 100, 1)) : '—'}</td>)}</tr> : null}
            </tbody></table>
          <p className="mt-2 text-[12px]">{tx('Bid spread %')}: <b className="tabular-nums">{fmtNum(ranked.spreadPct, 1)}</b>{ranked.spreadPct > SPREAD_WARN_PCT && <span className="ms-2 text-warn">{tx('The gap between quotes is large; confirm the scope of the lowest quote')}</span>}</p>
          <p className="mt-2 text-[11px] text-muted">{tx('The bid tab is confidential: only those who can see the RFQ see it. Attach the approved version to the PO\'s "Bid tabulation" attachment.')}</p>
        </section>
      )}

      {tab === 'tablo' && <BidEval supabase={supabase} rfqId={r.id} bidders={quoted.map((b: any) => ({ vendor_id: b.vendor_id, name: b.vendors?.name ?? '—', currency: b.currency, lead_days: b.lead_days, payment_terms: b.payment_terms, tech_result: b.tech_result, total: vendorTotal(b.vendor_id) }))} />}
      {tab === 'tablo' && <RoundsBox supabase={supabase} rfqId={r.id} open={open} names={Object.fromEntries(B.map((b: any) => [b.vendor_id, b.vendors?.name ?? '—']))} />}

      {tab === 'odul' && sale && <div className="p-4 sm:p-6"><section className="card flex flex-wrap items-center gap-x-4 gap-y-3 p-4"><p className="min-w-0 flex-1 basis-64">{tx('The auction {no} is a sale: the highest price wins and no order is written.', { no: sale.number })}</p><Link href={`/app/rfq/${r.id}?sekme=ihale`} className="btn-ghost">{tx('Open the auction')}</Link></section></div>}
      {tab === 'odul' && !sale && (
        <div className="space-y-4 p-4 sm:p-6">
          {won.length > 0 && <AuctionAward rfq={r.id} won={won} lines={lines ?? []} name={(v) => B.find((b: any) => b.vendor_id === v)?.vendors?.name ?? '—'} awards={aw} price={latest} />}
          {byHand.length > 0 && <form action={saveAwards} className="card overflow-x-auto p-4">
            <input type="hidden" name="rfq_id" value={r.id} />
            <div className="flex items-center gap-2"><p className="kicker flex-1">{tx('Award by item (split awards are possible)')}</p><button name="mode" value="lowest" className="btn-ghost">{tx('Give each item to the lowest acceptable quote')}</button></div>
            <table className="tbl mt-2"><thead><tr><th>#</th><th>{tx('Item description')}</th><th className="text-end">{tx('Qty')}</th>{quoted.map((b: any) => <th key={b.vendor_id}>{b.vendors?.name}</th>)}</tr></thead>
              <tbody>{byHand.map((l) => <tr key={l.id}><td className="font-mono">{fmtNum(l.item_no, 0)}</td><td>{l.description}</td><td className="text-end">{fmtNum(l.qty, 3)}</td>
                {quoted.map((b: any) => { const a = aw.find((x) => x.rfq_line_id === l.id && x.vendor_id === b.vendor_id); return <td key={b.vendor_id}><input inputMode="decimal" name={`a_${l.id}_${b.vendor_id}`} defaultValue={amountInput(a?.qty, 6)} placeholder={latest(l.id, b.vendor_id)?.unit_price != null ? fmtMoney(latest(l.id, b.vendor_id)!.unit_price) : ''} disabled={b.tech_result === 'rejected'} className="input !w-24 !py-1" /></td>; })}</tr>)}</tbody></table>
            <button name="mode" value="manual" className="btn-gold mt-2">{tx('Save award')}</button>
          </form>}
          <AwardDecisions supabase={supabase} rfqId={r.id} bidders={B.filter((b: any) => b.status === 'quoted' || aw.some((a) => a.vendor_id === b.vendor_id)).map((b: any) => ({ vendor_id: b.vendor_id, name: b.vendors?.name ?? '—', tech_result: b.tech_result, status: b.status, rank: rankOf(b.vendor_id)?.rank ?? null, diffPct: rankOf(b.vendor_id)?.diffPct ?? null, awarded: aw.some((a) => a.vendor_id === b.vendor_id) }))} />
          <section className="card p-4">
            <p className="kicker">{tx('Winners → draft PO')}</p>
            <div className="mt-2 space-y-2">{Array.from(new Set(aw.map((a) => a.vendor_id))).map((vid) => { const b: any = B.find((x: any) => x.vendor_id === vid); const amt = aw.filter((a) => a.vendor_id === vid).reduce((s, a) => s + Number(a.qty) * Number(latest(a.rfq_line_id, vid)?.unit_price ?? 0), 0);
              return <form key={vid} action={createPoFromAward} className="flex flex-wrap items-center gap-3 rounded-lg border border-border/60 p-2"><input type="hidden" name="rfq_id" value={r.id} /><input type="hidden" name="vendor_id" value={vid} /><span className="min-w-[200px] flex-1">{tx('{name} · {length} items · {a} {currency}', { name: b?.vendors?.name, length: aw.filter((a) => a.vendor_id === vid).length, a: fmtMoney(amt), currency: b?.currency })}</span>{(agreed ?? []).some((x) => x.vendor_id === vid) ? <Link href={`/app/agreements/${agreed!.find((x) => x.vendor_id === vid)!.id}`} className="text-[13px] text-gold hover:underline">{tx('Agreement {no}', { no: agreed!.find((x) => x.vendor_id === vid)!.number })}</Link> : may('procurement.ba.create') && <button formAction={agreementFromAward} className="btn-ghost" title={tx('The prices stay valid for later orders')}>{tx('Open a blanket agreement')}</button>}{(ordered ?? []).some((x) => x.vendor_id === vid) ? ordered!.filter((x) => x.vendor_id === vid).map((x) => <Link key={x.id} href={`/app/orders/${x.id}`} className="text-[13px] text-gold hover:underline">{tx('Order {no}', { no: x.number })}</Link>) : <button className="btn-gold">{tx('Create PO')}</button>}</form>; })}</div>
            {!aw.length && <p className="mt-2 text-sm text-muted">{tx('No award yet.')}</p>}
          </section>
        </div>
      )}

      {tab === 'iletisim' && <QaRoom supabase={supabase} rfqId={r.id} open={open} names={Object.fromEntries(B.map((b: any) => [b.vendor_id, b.vendors?.name ?? '—']))} />}
      {tab === 'iletisim' && (
        <div className="grid grid-cols-1 items-start gap-4 px-4 text-[13px] sm:px-6 lg:grid-cols-2">
          <RfqFiles supabase={supabase} rfq={r.id} may={may('rfq_vendors')} back={`/app/rfq/${r.id}?sekme=iletisim`} />
          {talks.length > 0 && <RfqMessages rfq={r.id} firms={talks} may={may('rfq_vendors')} first={talks.find((t) => t.id === searchParams.firma)?.id ?? null} />}
        </div>)}
      {tab === 'iletisim' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <section className="card p-4 lg:col-span-2">
            <p className="kicker">{tx('All vendor communication is recorded in the RFQ (for audit)')}</p>
            <ul className="mt-3 space-y-2 text-sm">{(msgs ?? []).map((m) => <li key={m.id} className={`rounded-lg p-2 ${m.kind === 'answer' ? 'ms-8 bg-surface-2' : 'bg-surface-2/50'}`}><p className="text-[11px] text-muted">{({ question: tx('Question'), answer: tx('Answer'), note: tx('Note'), call: tx('Phone'), email: 'E-posta', chat: tx('Message'), notice: tx('Announcement') } as any)[m.kind]} · {[B.find((b: any) => b.vendor_id === m.vendor_id)?.vendors?.name ?? tx('All bidders'), who(m.author), fmtDateTime(m.created_at)].filter((x) => x && x !== '—').join(' · ')}</p><p>{m.body}</p></li>)}</ul>
          </section>
          <May write={may('rfq_messages')} hide><form action={addMessage} className="card h-fit space-y-2 p-4">
            <input type="hidden" name="rfq_id" value={r.id} />
            <p className="kicker">{tx('Add record')}{' '}{r.qa_deadline && <span className="normal-case text-muted">{tx('· Q&A deadline {a}', { a: fmtDate(r.qa_deadline) })}</span>}</p>
            <select name="kind" className="input"><option value="question">{tx('Question (from vendor)')}</option><option value="answer">{tx('Answer (to all bidders)')}</option><option value="note">{tx('Note')}</option><option value="call">{tx('Phone call')}</option><option value="email">{tx('E-mail summary')}</option></select>
            <select name="vendor_id" className="input"><option value="">{tx('All bidders')}</option>{B.map((b: any) => <option key={b.vendor_id} value={b.vendor_id}>{b.vendors?.name}</option>)}</select>
            <select name="category" className="input"><option value="">{tx('No category')}</option>{CATS.map((k) => <option key={k} value={k}>{catLabel(k)}</option>)}</select>
            <textarea name="body" required rows={4} className="input" />
            <button className="btn-gold">{tx('Save')}</button>
          </form></May>
        </div>
      )}
    </div>
  );
}
