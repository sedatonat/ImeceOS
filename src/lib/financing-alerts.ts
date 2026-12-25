import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { addDays, dayDiff } from './claims';
import { LETTER_STEP, letterStep, LIMIT_NAME, roomOf, roomState, whole } from './financing';
import { loadBack, loadBanks, loadDraws, loadDues, loadFx, loadLetters, loadLimits, loadLoans, loadUse } from './financing-server';
import { fmtDay, fmtNum } from './format';
import { tx } from './tx';

/** Alert center: instalments and money that is expected, the strict days of letters of credit, limits that are nearly full or end, and guarantee letters that could come back (0162). Empty for people who may not see limits and loans. */
export async function financingAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const banks = await loadBanks(s).catch(() => null);
  if (!banks?.live.length) return [];
  const [limits, use, back, loans, dues, letters, draws, fx] = await Promise.all([loadLimits(s).catch(() => []), loadUse(s).catch(() => []), loadBack(s).catch(() => []), loadLoans(s).catch(() => []), loadDues(s).catch(() => new Map()), loadLetters(s).catch(() => []), loadDraws(s).catch(() => []), loadFx(s)]);
  const live = loans.filter((l) => l.status === 'active'), amount = (v: number, c: string) => `${fmtNum(v, 0)} ${c}`, name = (id: string) => banks.of(id)?.name ?? '', letter = new Map(letters.map((c) => [c.id, c])), owner = tx('Finance');
  const instalments = live.filter((l) => l.money_on).flatMap((l) => (dues.get(l.id) ?? []).filter((d: any) => !d.paid_on && !d.invoice_id && d.due_on <= addDays(today, 7)).map((d: any) => ({ label: `${l.title} · ${name(l.bank_id)}`, sub: amount(whole(d), l.currency), href: `/app/financing/loans?id=${l.id}&do=pay`, when: d.due_on as string })));
  const papers = draws.filter((d) => !d.paid_on && d.pay_on <= addDays(today, 7)).map((d) => { const c = letter.get(d.letter_id)!; return { label: `${c.number ?? tx('Letter of credit')} · ${name(c.bank_id)}`, sub: amount(d.amount, c.currency), href: `/app/financing/letters?id=${c.id}`, when: d.pay_on }; });
  const expected = live.filter((l) => !l.money_on && l.start_on < today).map((l) => ({ label: `${l.title} · ${name(l.bank_id)}`, sub: tx('the money was expected, nobody has entered it'), href: `/app/financing/loans?id=${l.id}&do=money`, when: l.start_on }));
  const strict = letters.map((c) => ({ c, s: letterStep(c, draws, today) })).filter(({ s }) => (s.step === 'ship' || s.step === 'present' || s.step === 'late') && s.on && s.on <= addDays(today, 21));
  const full = banks.live.flatMap((b) => { const mine = limits.filter((l) => l.bank_id === b.id), ends = mine.filter((l) => l.valid_until && l.valid_until <= addDays(today, 45)).map((l) => l.valid_until!).sort()[0], href = `/app/financing?bank=${b.id}`;
    return [...roomOf(mine, use.filter((u) => u.bank_id === b.id), fx).filter((r) => ['over', 'tight'].includes(roomState(r)) && !r.capped).map((r) => ({ label: `${b.name} · ${LIMIT_NAME[r.kind]}`, sub: r.free! < 0 ? tx('{a} over the limit', { a: amount(-r.free!, r.currency) }) : tx('only {a} is free', { a: amount(r.free!, r.currency) }), href })), ...(ends ? [{ label: b.name, sub: tx('the limits have to be renewed'), href, when: ends }] : [])]; });
  return [
    { key: 'finans-taksit', group: tx('Financing'), level: 'r', title: tx('A payment to a bank is due'), owner, why: tx('A late instalment raises the interest and is reported to the credit register.'), rows: [...instalments, ...papers, ...expected].sort((a, b) => (a.when ?? '').localeCompare(b.when ?? '')) },
    { key: 'finans-akreditif', group: tx('Financing'), level: 'r', title: tx('A letter of credit is close to its last day'), owner: tx('Finance and purchasing'), why: tx('One day late and the bank refuses the documents; an extension has to be asked for before that day.'), rows: strict.map(({ c, s: st }) => ({ label: [c.number ?? tx('Letter of credit'), c.goods].filter(Boolean).join(' · '), sub: st.on! < today ? tx('{n} days late', { n: dayDiff(st.on!, today) }) : LETTER_STEP[st.step], href: `/app/financing/letters?id=${c.id}`, when: st.on })) },
    { key: 'finans-limit', group: tx('Financing'), level: 'a', title: tx('A bank limit is nearly full or ends soon'), owner, why: tx('Without room in the limit no bid bond and no performance bond can be given for new work.'), rows: full },
    { key: 'finans-mektup', group: tx('Financing'), level: 'b', title: tx('Letters of guarantee that could come back'), owner: tx('Finance and contracts'), why: tx('They fill the limit and cost commission as long as the client keeps them.'), rows: back.map((r) => ({ label: [r.number, r.bank].filter(Boolean).join(' · '), sub: amount(r.free, r.currency), href: `/app/cost/bonds?id=${r.bond_id}`, when: r.why === 'expired' ? r.expiry_date : null })) },
  ];
}
