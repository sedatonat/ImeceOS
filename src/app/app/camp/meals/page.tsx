import Link from 'next/link';
import { FileWarning, Soup, Trash2, UtensilsCrossed } from 'lucide-react';
import { Empty, Field, Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { addMonths, billLines, leftOver, mealDays, MEAL_NAME, MEALS, monthOf, suggest } from '@/lib/camp';
import { loadBills, loadCamps, loadFirms, loadMealMonths, loadMeals, loadPrices, loadSleeping } from '@/lib/camp-server';
import { addDays } from '@/lib/claims';
import { loadVendors } from '@/lib/completions-server';
import { monthLabel } from '@/lib/finance';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { saveBill, saveMeals } from '../actions';
import { CampPick, NoCamp } from '../parts';
import { numberInput } from '@/lib/number';

type SP = { c?: string; d?: string; w?: string; m?: string };

/** Meals: how many to order for tomorrow, how many ate, and whether the caterer's invoice agrees with that. */
export default async function Meals(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst(), [camps, rights, vendors] = await Promise.all([loadCamps(supabase), loadRights(supabase, 'camp'), loadVendors(supabase)]), cur = camps.of(sp.c) ?? camps.live[0];
  const head = <PageTitle title={tx('Meals')} sub={cur ? `${cur.name} · ${camps.job(cur)}` : tx('What to order, who ate, and whether the invoice is right')}><CampPick camps={camps} cur={cur?.id} one keep={{ w: sp.w }} /></PageTitle>;
  if (!cur) return <div>{head}<div className="p-4 sm:p-6"><NoCamp can={rights.has('camp.setup.change')} /></div></div>;
  const what = sp.w === 'eaten' ? 'eaten' : 'ordered', day = /^\d{4}-\d{2}-\d{2}$/.test(sp.d ?? '') ? sp.d! : what === 'ordered' ? addDays(today, 1) : today;
  const from = addDays([day, today].sort()[0], -31), money = rights.has('camp.charges.view'), bills = money ? await loadBills(supabase, addMonths(monthOf(today), -6)) : [];
  const month = /^\d{4}-\d{2}/.test(sp.m ?? '') ? monthOf(`${sp.m!.slice(0, 7)}-01`) : addMonths(monthOf(today), -1);
  const [rows, sleeping, firms, prices, months] = await Promise.all([loadMeals(supabase, cur.id, from, [day, addDays(today, 1)].sort()[1]), loadSleeping(supabase, cur.id, day), loadFirms(supabase, cur.id), loadPrices(supabase, cur.id), loadMealMonths(supabase, addMonths(monthOf(today), -6))]);
  const can = rights.has('camp.meals.change'), url = (o: Partial<SP>) => `/app/camp/meals?${new URLSearchParams(Object.entries({ c: cur.id, w: sp.w, d: sp.d, m: sp.m, ...o }).filter(([, v]) => v) as [string, string][])}`;
  const night = rows.some((r) => r.meal === 'night'), meals = MEALS.filter((m) => m !== 'night' || night || prices.some((p) => p.item === 'night')), at = (v: string | null, m: string, d = day) => rows.find((r) => r.vendor_id === v && r.meal === m && r.day === d);
  const eaters: (string | null)[] = [null, ...new Set([...firms.map((f) => f.vendor_id), ...rows.filter((r) => r.vendor_id && r.day >= addDays(today, -14)).map((r) => r.vendor_id!), ...[...sleeping.keys()].filter((v): v is string => !!v)])];
  const days = mealDays(rows), last = days.filter((d) => d.day <= today && d.eaten !== null), left = leftOver(last), top = Math.max(1, ...days.map((d) => Math.max(d.ordered, d.eaten ?? 0))), tomorrow = days.find((d) => d.day === addDays(today, 1));
  const cost = money ? MEALS.reduce((a, m) => { const p = Number(prices.find((x) => x.item === m)?.cost ?? 0); return a + rows.filter((r) => r.meal === m && r.eaten !== null).reduce((x, r) => x + (Number(r.ordered ?? 0) - r.eaten!) * p, 0); }, 0) : 0;
  const bill = bills.find((b) => b.camp_id === cur.id && b.month === month), lines = billLines(months.filter((m) => m.camp_id === cur.id && m.month === month), bill, prices, cur.pay_by), over = lines.reduce((a, l) => a + l.amount, 0);
  const entered = eaters.some((v) => meals.some((m) => (at(v, m)?.[what] ?? null) !== null)), total = (m: string, k: 'ordered' | 'eaten') => eaters.reduce((a, v) => a + Number(at(v, m)?.[k] ?? 0), 0);
  const hint = new Map(eaters.flatMap((v) => meals.map((m) => [`${v ?? ''}|${m}`, suggest(rows, day, m, v, sleeping.get(v) ?? 0)] as const)));
  return (
    <div>{head}
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Order for tomorrow')} value={tomorrow?.ordered ? fmtNum(tomorrow.ordered, 0) : tx('Not entered')} icon={UtensilsCrossed} tone={tomorrow?.ordered ? undefined : 'gold'} sub={tomorrow?.ordered ? tx('meals in all') : tx('the numbers below are ready to be sent')} href={url({ w: undefined, d: undefined })} />
          <Stat label={tx('Eaten on the last day')} value={last.length ? fmtNum(last[last.length - 1].eaten!, 0) : '—'} icon={Soup} sub={last.length ? tx('{n} were ordered', { n: fmtNum(last[last.length - 1].ordered, 0) }) : tx('no count yet')} />
          <Stat label={tx('Left over in 30 days')} value={left.ordered ? tx('{n}%', { n: left.pct }) : '—'} icon={Trash2} tone={left.pct >= 12 ? 'danger' : left.pct >= 8 ? 'warn' : undefined} sub={money && cost > 0 ? tx('about {v}', { v: `${fmtNum(cost, 0)} ${cur.currency}` }) : tx('{n} meals', { n: fmtNum(left.left, 0) })} />
          {money ? <Stat label={tx('Invoice against our count')} value={!bill ? tx('Not entered') : over ? `${fmtNum(over, 0)} ${cur.currency}` : tx('Agrees')} icon={FileWarning} tone={!bill ? 'gold' : over > 0 ? 'danger' : 'ok'} sub={monthLabel(month.slice(0, 7))} href="#bill" /> : <Stat label={tx('People in the camp')} value={fmtNum([...sleeping.values()].reduce((a, n) => a + n, 0), 0)} icon={Soup} sub={tx('tonight, without those on leave')} />}
        </StatGrid>

        <Section title={what === 'ordered' ? tx('Order for {d}', { d: fmtDate(day) }) : tx('Who ate on {d}', { d: fmtDate(day) })} sub={what === 'ordered' ? tx('The suggestion is the average of the last days of the same kind; Sundays are counted apart.') : tx('Count the plates or the cards at the door.')} pad={false}
          action={<span className="flex gap-1.5"><Link href={url({ d: addDays(day, -1) })} scroll={false} className="btn-ghost" aria-label={tx('Previous day')}>←</Link><Link href={url({ d: addDays(day, 1) })} scroll={false} className="btn-ghost" aria-label={tx('Next day')}>→</Link></span>}>
          <nav className="flex gap-1 border-b border-border px-2">{([['ordered', tx('Order')], ['eaten', tx('Eaten')]] as const).map(([k, l]) => <Link key={k} href={url({ w: k === 'eaten' ? 'eaten' : undefined, d: undefined })} scroll={false} aria-current={what === k ? 'page' : undefined} className={`-mb-px border-b-2 px-3 py-2.5 text-[13px] ${what === k ? 'border-layer font-semibold' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}</nav>
          <form action={saveMeals}><input type="hidden" name="camp_id" value={cur.id} /><input type="hidden" name="day" value={day} /><input type="hidden" name="what" value={what} /><input type="hidden" name="back" value={url({})} />
            <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Who')}</th>{meals.map((m) => <th key={m} className="!text-end">{MEAL_NAME[m]}</th>)}</tr></thead>
              <tbody>{eaters.map((v) => <tr key={v ?? 'own'}><td><input type="hidden" name="vendor" value={v ?? ''} /><span className="block font-medium">{v ? vendors.name(v) : tx('Our people')}</span><span className="hidden text-[12px] text-muted sm:block">{tx('{n} sleep in the camp', { n: sleeping.get(v) ?? 0 })}</span></td>
                {meals.map((m) => { const row = at(v, m), now = row?.[what] ?? null, s = hint.get(`${v ?? ''}|${m}`) ?? null; return (
                  <td key={m} className="text-end">{can ? <input name={`n_${v ?? ''}_${m}`} inputMode="numeric" defaultValue={numberInput(now ?? (what === 'ordered' && !entered ? s ?? '' : ''))} placeholder={what === 'eaten' && row?.ordered ? String(row.ordered) : ''} aria-label={`${v ? vendors.name(v) : tx('Our people')} · ${MEAL_NAME[m]}`} className="input !w-20 text-end tabular-nums" /> : <span className="tabular-nums">{now ?? '—'}</span>}
                    <span className="mt-0.5 block text-[11px] tabular-nums text-muted">{what === 'eaten' ? (row?.ordered ? tx('ordered {n}', { n: row.ordered }) : ' ') : s ? tx('suggested {n}', { n: s }) : ' '}</span></td>); })}</tr>)}</tbody>
              {entered && <tfoot><tr className="font-semibold"><td>{tx('Total')}</td>{meals.map((m) => <td key={m} className="text-end tabular-nums">{fmtNum(total(m, what), 0)}</td>)}</tr></tfoot>}</table></div>
            {can && (what === 'ordered' || day <= today) && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-4 py-3"><span className="text-[12px] text-muted">{what === 'ordered' && !entered ? tx('Nothing is saved yet; these are suggestions.') : ''}</span><button className="btn-gold">{what === 'ordered' ? tx('Save the order') : tx('Save the count')}</button></div>}
          </form>
        </Section>

        {last.length > 3 && <Section title={tx('Ordered and eaten')} sub={tx('All meals of a day. The pale part was ordered and not eaten.')}>
          <ol className="flex h-40 items-end gap-[3px]">{days.filter((d) => d.day <= today && d.day > addDays(today, -31)).map((d) => (
            <li key={d.day} title={`${fmtDate(d.day)}: ${tx('{o} ordered, {e} eaten', { o: d.ordered, e: d.eaten ?? '—' })}`} className="group relative flex h-full flex-1 items-end"><span className="relative block w-full overflow-hidden rounded-t-md bg-gold/25" style={{ height: `${(Math.max(d.ordered, d.eaten ?? 0) / top) * 100}%` }}><span className="absolute inset-x-0 bottom-0 rounded-t-md bg-gold" style={{ height: `${d.eaten === null ? 0 : (d.eaten / Math.max(d.ordered, d.eaten, 1)) * 100}%` }} /></span></li>))}</ol>
          <p className="mt-2 flex justify-between text-[11px] text-muted"><span>{fmtDate(addDays(today, -30))}</span><span>{fmtDate(today)}</span></p>
        </Section>}

        {money && <div id="bill" className="scroll-mt-4"><Section title={tx("The caterer's invoice")} sub={`${cur.caterer_id ? `${vendors.name(cur.caterer_id)} · ` : ''}${cur.pay_by === 'ordered' ? tx('paid for what we order') : tx('paid for what is eaten')}`} pad={false}
          action={<span className="flex items-center gap-1.5 text-[13px]"><Link href={url({ m: addMonths(month, -1).slice(0, 7) }) + '#bill'} scroll={false} className="btn-ghost" aria-label={tx('Previous month')}>←</Link><span className="min-w-[92px] text-center">{monthLabel(month.slice(0, 7))}</span><Link href={url({ m: addMonths(month, 1).slice(0, 7) }) + '#bill'} scroll={false} className="btn-ghost" aria-label={tx('Next month')}>→</Link></span>}>
          {!lines.length ? <Empty compact title={tx('No meals were counted in this month')} /> : (
            <form action={saveBill}><input type="hidden" name="camp_id" value={cur.id} /><input type="hidden" name="month" value={month} /><input type="hidden" name="back" value={url({}) + '#bill'} />
              <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Meal')}</th><th className="!text-end">{tx('Our count')}</th><th className="!text-end">{tx('On the invoice')}</th><th className="!text-end">{tx('Difference')}</th><th className="hidden !text-end md:table-cell">{tx('Amount')}</th></tr></thead>
                <tbody>{lines.map((l) => <tr key={l.meal}><td className="font-medium">{MEAL_NAME[l.meal]}</td><td className="text-end tabular-nums">{fmtNum(l.counted, 0)}</td><td className="text-end">{rights.has('camp.charges.change') ? <input name={l.meal} inputMode="numeric" defaultValue={numberInput(l.billed)} aria-label={`${MEAL_NAME[l.meal]}: ${tx('On the invoice')}`} className="input ms-auto !w-24 text-end tabular-nums" /> : <span className="tabular-nums">{l.billed ?? '—'}</span>}</td>
                  <td className={`text-end tabular-nums ${l.diff > 0 ? 'font-semibold text-danger' : l.diff < 0 ? 'text-ok' : 'text-muted'}`}>{l.billed === null ? '—' : l.diff > 0 ? `+${fmtNum(l.diff, 0)}` : fmtNum(l.diff, 0)}</td><td className="hidden text-end tabular-nums md:table-cell">{l.billed === null ? '—' : fmtNum(l.amount, 0)}</td></tr>)}</tbody></table></div>
              <div className="space-y-3 border-t border-border/70 px-4 py-3">
                {bill && <p className={`text-[14px] font-medium ${over > 0 ? 'text-danger' : 'text-ok'}`}>{over > 0 ? tx('The invoice is {v} higher than our count. Ask for a credit note before it is paid.', { v: `${fmtNum(over, 0)} ${cur.currency}` }) : over < 0 ? tx('The invoice is {v} lower than our count.', { v: `${fmtNum(-over, 0)} ${cur.currency}` }) : tx('The invoice agrees with our count.')}</p>}
                {rights.has('camp.charges.change') ? <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[180px_minmax(0,1fr)_auto]"><Field label={tx('Invoice number')}><input name="invoice_no" maxLength={60} defaultValue={bill?.invoice_no ?? ''} className="input" /></Field><Field label={tx('Note')}><input name="note" maxLength={500} defaultValue={bill?.note ?? ''} className="input" /></Field><button className="btn-ghost">{tx('Compare and save')}</button></div> : bill?.note && <p className="text-[13px] text-muted">{bill.note}</p>}
              </div>
            </form>)}
        </Section></div>}
      </div>
    </div>
  );
}
