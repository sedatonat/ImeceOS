import Link from 'next/link';
import { CircleCheck, HandCoins, Hourglass, Moon } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import { Empty, Pill, Section, SidePanel, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay, fmtNum, fmtMoney } from '@/lib/format';
import { addMonths, lastDay, MEAL_NAME, MEALS, monthOf, nights, type Charge, type FirmMonth } from '@/lib/camp';
import { loadCamps, loadCharges, loadFirmMonth, loadFirms, loadPrices, loadStays } from '@/lib/camp-server';
import { loadVendors } from '@/lib/completions-server';
import { claimStatusLabel, isClaimOpen } from '@/lib/contract';
import { monthLabel } from '@/lib/finance';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { chargeFirm, undoCharge } from '../actions';
import { CampPick, NoCamp } from '../parts';

type SP = { c?: string; m?: string; v?: string };

/** What each firm owes for beds and meals of a month, with the nights of every person as proof, and the receivable that comes out of it. */
export default async function CampFirms(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst(), [camps, rights, vendors] = await Promise.all([loadCamps(supabase), loadRights(supabase, 'camp'), loadVendors(supabase)]);
  const month = /^\d{4}-\d{2}/.test(sp.m ?? '') ? monthOf(`${sp.m!.slice(0, 7)}-01`) : addMonths(monthOf(today), -1), over = lastDay(month) < today, cur = sp.c ? camps.of(sp.c) : null;
  const url = (o: Partial<SP>) => `/app/camp/firms?${new URLSearchParams(Object.entries({ c: cur?.id, m: month.slice(0, 7), ...o }).filter(([, v]) => v) as [string, string][])}`;
  const head = <PageTitle title={tx('What the firms owe')} sub={tx('Beds and meals of a month, charged with proof instead of an argument')}><CampPick camps={camps} cur={cur?.id} keep={{ m: month.slice(0, 7) }} />
    <span className="flex items-center gap-1.5 text-[13px]"><Link href={url({ m: addMonths(month, -1).slice(0, 7) })} className="btn-ghost" aria-label={tx('Previous month')}>←</Link><span className="min-w-[92px] text-center font-medium">{monthLabel(month.slice(0, 7))}</span><Link href={url({ m: addMonths(month, 1).slice(0, 7) })} className="btn-ghost" aria-label={tx('Next month')}>→</Link></span></PageTitle>;
  if (!camps.list.length) return <div>{head}<div className="p-4 sm:p-6"><NoCamp can={rights.has('camp.setup.change')} /></div></div>;
  if (!rights.has('camp.charges.view')) return <div>{head}<div className="p-4 sm:p-6"><div className="card"><Empty title={tx('Amounts are not shown to you')} text={tx('This page needs the permission “Camp: see prices and amounts”.')} /></div></div></div>;
  const list = cur ? [cur] : camps.live, [months, charges, firms, prices] = await Promise.all([Promise.all(list.map((c) => loadFirmMonth(supabase, c.id, month))), loadCharges(supabase, month), loadFirms(supabase), loadPrices(supabase)]);
  const { data: claims } = await supabase.from('vendor_claims').select('id, status').in('id', charges.map((c) => c.claim_id).filter((x): x is string => !!x).concat('00000000-0000-0000-0000-000000000000'));
  type Line = { camp: (typeof list)[number]; r: FirmMonth; charge?: Charge; status?: string };
  const lines: Line[] = list.flatMap((camp, i) => months[i].filter((r) => r.nights || r.empty_nights || MEALS.some((m) => r[m])).map((r) => { const charge = charges.find((c) => c.camp_id === camp.id && c.vendor_id === r.vendor_id && c.month === month); return { camp, r, charge, status: claims?.find((x) => x.id === charge?.claim_id)?.status }; })).sort((a, b) => b.r.amount - a.r.amount);
  const due = lines.filter((l) => !l.charge && l.r.amount > 0), sums = (xs: Line[], of: (l: Line) => number) => { const by = new Map<string, number>(); for (const l of xs) by.set(l.camp.currency, (by.get(l.camp.currency) ?? 0) + of(l)); return [...by].filter(([, v]) => v).map(([k, v]) => `${fmtNum(v, 0)} ${k}`); };
  const can = rights.has('camp.charges.change'), sel = lines.find((l) => `${l.camp.id}:${l.r.vendor_id}` === sp.v), firm = sel && firms.find((f) => f.camp_id === sel.camp.id && f.vendor_id === sel.r.vendor_id), price = (item: string) => Number(prices.find((p) => p.camp_id === sel?.camp.id && p.item === item)?.charge ?? 0);
  const proof = (sel ? await loadStays(supabase, sel.camp.id, sel.r.vendor_id, month) : []).map((s) => ({ ...s, n: nights(s, month, today) })).filter((s) => s.n > 0).sort((a, b) => a.person.localeCompare(b.person, 'tr'));
  const count = (l: Line) => MEALS.reduce((a, m) => a + l.r[m], 0), State = ({ l }: { l: Line }) => l.charge ? <Pill tone={l.status && !isClaimOpen(l.status) ? 'ok' : 'gold'}>{l.status && l.status !== 'open' ? claimStatusLabel(l.status) : tx('Charged')}</Pill> : l.r.amount > 0 ? <Pill tone={over ? 'warn' : 'muted'}>{over ? tx('Not charged') : tx('Month is running')}</Pill> : <Pill>{tx('Free of charge')}</Pill>;
  const Sums = ({ xs, of }: { xs: Line[]; of: (l: Line) => number }) => { const v = sums(xs, of); return v.length ? <span className={v.length > 1 ? 'block text-[17px] leading-snug' : ''}>{v.map((x) => <span key={x} className="block whitespace-nowrap">{x}</span>)}</span> : <>—</>; };
  return (
    <div>{head}
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={over ? tx('Still to charge') : tx('So far this month')} value={<Sums xs={due} of={(l) => l.r.amount} />} icon={HandCoins} tone={over && due.length ? 'gold' : undefined} sub={tx('{n} firms', { n: due.length })} />
          <Stat label={tx('Charged')} value={<Sums xs={lines.filter((l) => l.charge)} of={(l) => Number(l.charge!.amount)} />} icon={CircleCheck} tone="ok" sub={tx('{n} firms', { n: lines.filter((l) => l.charge).length })} />
          <Stat label={tx('Nights of the firms')} value={fmtNum(lines.reduce((a, l) => a + l.r.nights, 0), 0)} icon={Moon} sub={tx('{n} meals', { n: fmtNum(lines.reduce((a, l) => a + count(l), 0), 0) })} />
          <Stat label={tx('Kept but empty')} value={fmtNum(lines.reduce((a, l) => a + l.r.empty_nights, 0), 0)} icon={Hourglass} sub={tx('nights the firm agreed to pay')} />
        </StatGrid>
        {!lines.length ? <div className="card"><Empty title={tx('No firm stayed or ate here in this month')} /></div> : (
          <Section title={tx('Firms')} sub={over ? tx('Check the proof, then record it. It becomes a receivable that is offset from the progress payment.') : tx('The month is not over: numbers still grow, nothing can be charged yet.')} pad={false}
            action={can && over && due.length > 1 && cur ? <form action={chargeFirm}><input type="hidden" name="camp_id" value={cur.id} /><input type="hidden" name="month" value={month} /><input type="hidden" name="back" value={url({})} />{due.map((l) => <input key={l.r.vendor_id} type="hidden" name="vendor" value={l.r.vendor_id} />)}<ConfirmButton className="btn-gold" title={tx('Charge {n} firms?', { n: due.length })} message={tx('{v} will be recorded as receivables. Each one can be taken back until it is settled with the firm.', { v: sums(due, (l) => l.r.amount).join(' + ') })} confirmLabel={tx('Yes, charge them')}>{tx('Charge all {n}', { n: due.length })}</ConfirmButton></form> : undefined}>
            <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Firm')}</th><th className="hidden !text-end md:table-cell">{tx('People')}</th><th className="hidden !text-end md:table-cell">{tx('Nights')}</th><th className="hidden !text-end lg:table-cell">{tx('Kept but empty')}</th><th className="hidden !text-end md:table-cell">{tx('Meals')}</th><th className="!text-end">{tx('Amount')}</th><th>{tx('Status')}</th></tr></thead>
              <tbody>{lines.map((l) => <tr key={`${l.camp.id}${l.r.vendor_id}`}><td><Link href={url({ v: `${l.camp.id}:${l.r.vendor_id}` })} scroll={false} className="font-medium hover:text-gold">{vendors.name(l.r.vendor_id)}</Link>{!cur && <span className="block text-[12px] text-muted">{l.camp.name}</span>}</td>
                <td className="hidden text-end tabular-nums md:table-cell">{l.r.people}</td><td className="hidden text-end tabular-nums md:table-cell">{fmtNum(l.r.nights, 0)}</td><td className="hidden text-end tabular-nums lg:table-cell">{l.r.empty_nights ? fmtNum(l.r.empty_nights, 0) : '—'}</td><td className="hidden text-end tabular-nums md:table-cell">{fmtNum(count(l), 0)}</td>
                <td className="whitespace-nowrap text-end font-medium tabular-nums">{fmtNum(l.charge ? Number(l.charge.amount) : l.r.amount, 0)} {l.camp.currency}</td><td><State l={l} /></td></tr>)}</tbody></table></div>
          </Section>)}
      </div>

      {sel && (
        <SidePanel title={vendors.name(sel.r.vendor_id)} sub={`${sel.camp.name} · ${monthLabel(month.slice(0, 7))}`} close={url({})} actions={<a href={`/api/camp/proof?c=${sel.camp.id}&v=${sel.r.vendor_id}&m=${month.slice(0, 7)}`} className="btn-ghost">Excel</a>}>
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3"><State l={sel} />{sel.charge && <Link href={`/app/vendors/claims?q=${encodeURIComponent(vendors.name(sel.r.vendor_id) ?? '')}`} className="text-[13px] text-gold hover:underline">{tx('Open the receivable')} →</Link>}</div>
            {!sel.charge && firm && (!firm.pays_beds || !firm.pays_meals) && <p className="text-[12px] text-muted">{!firm.pays_beds && !firm.pays_meals ? tx('By agreement this firm pays neither beds nor meals.') : !firm.pays_beds ? tx('By agreement this firm does not pay for beds.') : tx('By agreement this firm does not pay for meals.')}</p>}
            <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('What')}</th><th className="!text-end">{tx('Number')}</th><th className="!text-end">{tx('Price')}</th><th className="!text-end">{tx('Amount')}</th></tr></thead>
              <tbody>{([[tx('Nights'), sel.r.nights, 'bed', firm?.pays_beds ?? true], [tx('Beds kept but empty'), sel.r.empty_nights, 'bed', firm?.pays_beds ?? true], ...MEALS.map((m) => [MEAL_NAME[m], sel.r[m], m, firm?.pays_meals ?? true] as const)] as [string, number, string, boolean][]).filter(([, n]) => n > 0).map(([l, n, item, pays]) => (
                <tr key={l} className={pays ? '' : 'text-muted line-through'}><td>{l}</td><td className="text-end tabular-nums">{fmtNum(n, 0)}</td><td className="text-end tabular-nums">{fmtMoney(price(item))}</td><td className="text-end tabular-nums">{fmtMoney(n * price(item))}</td></tr>))}</tbody>
              <tfoot><tr className="font-semibold"><td colSpan={3}>{tx('Total')}</td><td className="whitespace-nowrap text-end tabular-nums">{fmtMoney(sel.charge ? Number(sel.charge.amount) : sel.r.amount)} {sel.camp.currency}</td></tr></tfoot></table></div>
            {sel.charge && Math.abs(Number(sel.charge.amount) - sel.r.amount) > 0.01 && <p className="rounded-xl border border-warn/40 bg-warn/10 px-3 py-2 text-[13px]">{tx('Records changed after this was charged. By today’s records the amount would be {v}.', { v: `${fmtMoney(sel.r.amount)} ${sel.camp.currency}` })}</p>}
            {can && !sel.charge && sel.r.amount > 0 && (over ? <form action={chargeFirm}><input type="hidden" name="camp_id" value={sel.camp.id} /><input type="hidden" name="month" value={month} /><input type="hidden" name="vendor" value={sel.r.vendor_id} /><input type="hidden" name="back" value={url({ v: sp.v })} /><button className="btn-gold w-full">{tx('Charge this to the firm')}</button><p className="mt-1.5 text-[12px] text-muted">{tx('It is recorded as a receivable and offset from the next progress payment.')}</p></form> : <p className="text-[13px] text-muted">{tx('It can be charged after {d}.', { d: fmtDay(lastDay(month)) })}</p>)}
            {can && sel.charge && (!sel.status || sel.status === 'open') && <form action={undoCharge}><input type="hidden" name="camp_id" value={sel.camp.id} /><input type="hidden" name="month" value={month} /><input type="hidden" name="vendor" value={sel.r.vendor_id} /><input type="hidden" name="back" value={url({ v: sp.v })} /><ConfirmButton className="btn-ghost" title={tx('Take the charge back?')} message={tx('The receivable is deleted. After a correction it can be charged again.')} confirmLabel={tx('Take it back')}>{tx('Take it back')}</ConfirmButton></form>}
            <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Proof: who slept here')}</p>
              {proof.length ? <ul className="divide-y divide-border/60 text-[13px]">{proof.map((s) => <li key={s.id} className="flex min-h-[36px] items-center justify-between gap-3"><span className="min-w-0">{s.person}<span className="block text-[12px] text-muted">{fmtDay(s.arrived_on)} – {s.left_on ? fmtDay(s.left_on) : tx('still here')}</span></span><span className="tabular-nums">{tx('{n} nights', { n: s.n })}</span></li>)}</ul> : <p className="text-[13px] text-muted">{rights.has('camp.beds.view') ? tx('Nobody slept here in this month.') : tx('Names are seen with the permission “Camp: see who stays where”.')}</p>}</div>
          </div>
        </SidePanel>)}
    </div>
  );
}
