import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { loadCashBase, loadCashItems, loadCheques, loadIncoming, loadTaxes } from './cash-desk-server';
import { currenciesOf, lastDay, shortage, shortMoney, weeksOf } from './cash-weeks';
import { ASK_AFTER, CHEQUE_KIND, chequeState } from './cheques';
import { addDays, dayDiff } from './claims';
import { fmtNum } from './format';
import { inState } from './incoming';
import { shortDay } from './supply-chain';
import { periodName, taxState } from './taxes';
import { tx, uiLang } from './tx';

/** Alert center: a week without enough money, cheques whose day has come, taxes, incoming invoices and changes nobody billed (0149). A person without the right reads empty lists. */
export async function cashDeskAlerts(s: SupabaseClient, today: string, want: (...keys: string[]) => boolean): Promise<Alert[]> {
  const base = want('nakit-acik') ? await loadCashBase(s).catch(() => null) : null;
  const [items, cheques, taxes, incoming, unbilled] = await Promise.all([
    base ? loadCashItems(s, lastDay(base.today)).catch(() => []) : [], want('cek-gun') ? loadCheques(s).catch(() => []) : [], want('vergi-gun') ? loadTaxes(s, addDays(today, -60), addDays(today, 5)).catch(() => []) : [], want('fatura-itiraz') ? loadIncoming(s).catch(() => []) : [],
    want('faturasiz-degisiklik') ? s.rpc('fin_unbilled').then((r) => (r.data ?? []) as any[]) : [],
  ]);
  const short = base ? currenciesOf(base, items).flatMap((c) => { const w = weeksOf(items, base, c), g = shortage(w, base.floors[c] ?? 0); return g ? [{ c, week: w[g.from], need: g.need }] : []; }) : [];
  const due = cheques.map((c) => ({ c, st: chequeState(c, today) })).filter(({ c, st }) => ['lost', 'show', 'overdue'].includes(st.state) || (st.state === 'asked' && st.days < -ASK_AFTER) || (c.side === 'out' && st.state === 'pay' && st.days <= 3)).sort((a, b) => a.st.days - b.st.days);
  const name = (t: { name: string; name_en: string | null }) => (uiLang() === 'en' ? t.name_en ?? t.name : t.name), money = (v: number | null, c: string) => `${fmtNum(v, 0)} ${c}`;
  return [
    { key: 'nakit-acik', group: tx('Finance'), level: 'r', title: tx('A week is short of money'), owner: tx('Finance'), why: tx('There is still time to move a payment or to call in what is late.'), rows: short.map((x) => ({ label: tx('{c}: week of {d}', { c: x.c, d: shortDay(x.week.start) }), sub: tx('{a} below the floor', { a: `${shortMoney(x.need)} ${x.c}` }), href: `/app/cost/cash-weeks?c=${x.c}`, when: x.week.start })) },
    { key: 'cek-gun', group: tx('Finance'), level: 'r', title: tx('The day of a cheque has come'), owner: tx('Finance'), why: tx('A cheque not shown to the bank in time loses its guarantee; ours must find money in the account.'), rows: due.slice(0, 50).map(({ c, st }) => ({ label: `${c.who} · ${CHEQUE_KIND[c.kind]} ${c.number}`, sub: [money(c.amount, c.currency), c.side === 'out' ? tx('we pay') : st.state === 'lost' ? tx('the time to show it has passed') : st.state === 'asked' ? tx('no answer from the bank for {n} days', { n: -st.days }) : tx('show it by {d}', { d: shortDay(c.show_by) })].join(' · '), href: `/app/cost/cheques?${c.side === 'out' ? 'v=out&' : ''}id=${c.id}`, when: c.due_on })) },
    { key: 'vergi-gun', group: tx('Finance'), level: 'a', title: tx('A tax or a return is due'), owner: tx('Accounting'), why: tx('Late interest and a penalty start the day after.'), rows: taxes.filter((t) => taxState(t, today).state !== 'done').map((t) => ({ label: `${name(t)} · ${periodName(t.freq, t.period)}`, sub: t.pays && t.amount !== null ? money(t.amount, 'TRY') : undefined, href: `/app/accounting/taxes?r=${t.rule_id}&d=${t.period}`, when: t.due_on })) },
    { key: 'fatura-itiraz', group: tx('Finance'), level: 'r', title: tx('Incoming invoice: the days to object are running out'), owner: tx('Accounting'), why: tx('What is not objected to in time counts as accepted.'), rows: incoming.filter((i) => { const st = inState(i, today); return st.state === 'waiting' && st.days <= 2; }).map((i) => ({ label: `${i.vendor ?? i.sender_name} · ${i.number ?? ''}`, sub: money(i.payable, i.currency), href: `/app/edoc/incoming?id=${i.id}`, when: i.object_by })) },
    { key: 'faturasiz-degisiklik', group: tx('Finance'), level: 'a', title: tx('Extra work nobody has billed'), owner: tx('Project manager · cost control'), why: tx('It costs money already, but it is in no progress payment.'), rows: unbilled.filter((r) => dayDiff(String(r.since), today) > 45).map((r) => ({ label: `${r.number} · ${r.title}`, sub: `${money(Number(r.amount) - Number(r.done), r.currency)} · ${tx('for {n} days', { n: dayDiff(String(r.since), today) })}`, href: `/app/cost/changes/unbilled?p=${r.project_id}`, when: String(r.since) })) },
  ];
}
