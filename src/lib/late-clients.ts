// Late clients (0166): what was said, what was promised and what comes next. Plain functions, no database.
import { addDays, dayDiff } from './claims';
import { fmtDay, fmtMoney } from './format';
import { L, tx } from './tx';

export type ChaseKind = 'mail' | 'call' | 'visit' | 'letter' | 'dispute' | 'legal';
export type Chase = { id: string; party_id: string; invoice_id: string | null; kind: ChaseKind; on_day: string; person: string | null; says: string | null; promise_on: string | null; promise_amount: number | null; currency: string | null; next_on: string | null; closed_on: string | null; result: string | null; created_by: string | null; created_at: string };
export type Promised = { id: string; party_id: string; promise_on: string; came: number; state: 'kept' | 'late' | 'waiting' | 'broken'; latest: boolean };
export type Step = { days: number; kind: ChaseKind };
export type Next = { k: 'legal' | 'dispute' | 'due' | 'waiting' | 'broken' | 'again' | 'step' | 'end'; on: string | null; kind?: ChaseKind; now: boolean };

export const CHASE_KIND = L({ mail: 'Reminder by e-mail', call: 'Phone call', visit: 'Visit', letter: 'Formal letter', dispute: 'They object', legal: 'With the lawyer' }) as Record<ChaseKind, string>;
export const PROMISE = L({ kept: 'Kept', late: 'Came late', waiting: 'Expected', broken: 'Did not come' }) as Record<Promised['state'], string>;
/** Used until the company writes its own order (acc_chase_steps). */
export const STEPS: Step[] = [{ days: 3, kind: 'mail' }, { days: 15, kind: 'call' }, { days: 30, kind: 'letter' }, { days: 60, kind: 'legal' }];
const RANK: Record<ChaseKind, number> = { dispute: 0, mail: 1, call: 2, visit: 2, letter: 3, legal: 4 };

/** What comes next with one client, and whether it is due now. `chases` newest first; `late`: the invoices past their day. */
export function nextStep(c: { oldest_due: string | null; next_due: string | null; late: string[] }, chases: Chase[], promises: Promised[], steps: Step[], today: string): Next {
  const open = (k: ChaseKind) => chases.filter((x) => x.kind === k && !x.closed_on), legal = open('legal')[0], objects = open('dispute');
  if (legal) return { k: 'legal', on: legal.on_day, now: false };
  if (!c.oldest_due) return { k: 'due', on: c.next_due, now: false };
  // An objection to one invoice does not hold back the others.
  if (objects.length && (objects.some((x) => !x.invoice_id) || c.late.every((i) => objects.some((x) => x.invoice_id === i)))) return { k: 'dispute', on: objects[0].on_day, now: false };
  const talks = chases.filter((x) => x.kind !== 'dispute'), last = talks[0], said = talks.find((x) => x.promise_on), state = said && promises.find((p) => p.id === said.id)?.state;
  if (said && state === 'waiting') return { k: 'waiting', on: said.promise_on, now: false };
  if (said && state === 'broken' && last.id === said.id) return { k: 'broken', on: said.promise_on, now: true };
  if (last?.next_on) return { k: 'again', on: last.next_on, now: last.next_on <= today };
  const days = dayDiff(c.oldest_due, today), got = Math.max(0, ...talks.filter((x) => x.on_day >= c.oldest_due!).map((x) => RANK[x.kind])), list = [...steps].sort((a, b) => a.days - b.days);
  const due = list.filter((s) => s.days <= days && RANK[s.kind] > got).at(-1);
  if (due) return { k: 'step', kind: due.kind, on: addDays(c.oldest_due, due.days), now: true };
  const coming = list.find((s) => s.days > days && RANK[s.kind] > got);
  return coming ? { k: 'step', kind: coming.kind, on: addDays(c.oldest_due, coming.days), now: false } : { k: 'end', on: last?.on_day ?? null, now: !last || dayDiff(last.on_day, today) >= 14 };
}
export type Client = { party_id: string; name: string; phone: string | null; email: string | null; property: boolean; cur: { currency: string; open: number; late: number }[]; late_n: number; oldest_due: string | null; next_due: string | null; paid_n: number; paid_late: number | null };
/** What is next, in words. */
export const nextText = (n: Next): string => {
  if (n.k === 'legal') return tx('with the lawyer since {d}', { d: fmtDay(n.on) });
  if (n.k === 'dispute') return tx('they object since {d}', { d: fmtDay(n.on) });
  if (n.k === 'due') return tx('falls due on {d}', { d: fmtDay(n.on) });
  if (n.k === 'waiting') return tx('money expected on {d}', { d: fmtDay(n.on) });
  if (n.k === 'broken') return tx('the money promised for {d} did not come: call', { d: fmtDay(n.on) });
  if (n.k === 'again') return n.now ? tx('ask again, agreed for {d}', { d: fmtDay(n.on) }) : tx('ask again on {d}', { d: fmtDay(n.on) });
  if (n.k === 'step') return n.now ? `${CHASE_KIND[n.kind!]}: ${tx('should have been done on {d}', { d: fmtDay(n.on) })}` : `${CHASE_KIND[n.kind!]}: ${fmtDay(n.on)}`;
  return tx('every step is done: decide how to go on');
};

/** Interest of the contract on one invoice until today, simple, 365 days. */
export const lateInterest = (open: number, due: string, pct: number | null | undefined, today: string) => (pct && dayDiff(due, today) > 0 ? Math.round(open * pct * dayDiff(due, today) / 365) / 100 : 0);
/** How far a client's word can be trusted: promises kept among those whose day has passed. */
export function word(promises: Promised[]) {
  const past = promises.filter((p) => p.state !== 'waiting');
  return { kept: past.filter((p) => p.state === 'kept').length, of: past.length };
}

export type ReminderData = { client: string; person: string | null; firm: string; today: string; payBy: string; rows: { number: string; due: string; open: number; currency: string; interest: number; pct: number | null; stop: string | null }[]; totals: string; interest: string; hard: boolean };
/** The text that goes to the client. It is written in the client's language, not in that of the page. */
export function reminderText(d: ReminderData, lang: 'tr' | 'en'): string {
  const tr = lang === 'tr', line = (r: ReminderData['rows'][number]) => `- ${r.number} · ${tr ? 'vade' : 'due'} ${fmtDay(r.due)} · ${fmtMoney(r.open)} ${r.currency} · ${dayDiff(r.due, d.today)} ${tr ? 'gün gecikti' : 'days late'}`;
  const stop = d.rows.map((r) => r.stop).filter((x): x is string => !!x).sort()[0], pct = d.rows.some((r) => r.pct);
  const out = tr
    ? [`Sayın ${d.person ?? d.client},`, '', 'Aşağıdaki faturaların ödeme günü geçti:', ...d.rows.map(line), '', `Toplam: ${d.totals}`, '',
      d.hard ? `Bu tutarı en geç ${fmtDay(d.payBy)} gününe kadar hesabımıza göndermenizi istiyoruz.` : `Ödeme gününü ${fmtDay(d.payBy)} tarihine kadar bildirmenizi rica ederiz.`,
      ...(d.hard && pct ? [`Sözleşmeye göre bugüne kadar işleyen gecikme faizi: ${d.interest}. Bu hakkımız saklıdır.`] : []), ...(d.hard && stop ? [`Sözleşme, ödeme yapılmazsa ${fmtDay(stop)} gününden sonra işi yavaşlatma ya da durdurma hakkı veriyor.`] : []),
      'Ödeme yapıldıysa dekontu iletmeniz yeterli.', '', 'Saygılarımızla,', d.firm]
    : [`Dear ${d.person ?? d.client},`, '', 'The following invoices are past their due date:', ...d.rows.map(line), '', `Total: ${d.totals}`, '',
      d.hard ? `We ask you to transfer this amount by ${fmtDay(d.payBy)} at the latest.` : `Please let us know the day of payment by ${fmtDay(d.payBy)}.`,
      ...(d.hard && pct ? [`Interest for late payment under the contract until today: ${d.interest}. We reserve this right.`] : []), ...(d.hard && stop ? [`If payment is not made, the contract gives us the right to slow down or suspend the work after ${fmtDay(stop)}.`] : []),
      'If you have already paid, please send us the receipt.', '', 'Kind regards,', d.firm];
  return out.join('\n');
}
