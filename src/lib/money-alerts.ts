import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { dayDiff } from './claims';
import { loadProjects } from './design-server';
import { doneOf, stageOf } from './final-account';
import { loadFinals } from './final-account-server';
import { fmtDay, fmtMoney, fmtNum, pctText } from './format';
import { nextText } from './late-clients';
import { loadLateClients } from './late-clients-server';
import { loadBankAccounts, loadLeft } from './statement-server';
import { tx } from './tx';

/** Days a line of the bank may stay open, and days after which a missing statement is worth a word. */
const OPEN = 7, SILENT = 10;

/** Alert center: the bank knows something our books do not, a client waits for a call, a subcontract can be closed (0166). */
export async function moneyAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const [accounts, clients, finals, projects, { data: ends }] = await Promise.all([
    loadBankAccounts(s).catch(() => []), loadLateClients(s, today).catch(() => ({ rows: [] } as unknown as Awaited<ReturnType<typeof loadLateClients>>)), loadFinals(s).catch(() => null), loadProjects(s), s.from('fin_prime_contracts').select('project_id, end_date').order('id').limit(500)]);
  const used = accounts.filter((a) => a.to_on), left = used.length ? await loadLeft(s, used).catch(() => []) : [], over = new Set((ends ?? []).filter((e: any) => e.end_date && e.end_date < today).map((e: any) => e.project_id as string));
  const bank = used.map((a) => { const old = left.filter((l) => l.account === a.id && dayDiff(l.on_day, today) > OPEN), silent = dayDiff(a.to_on!, today); return { a, old, silent }; }).filter((x) => x.old.length || x.silent > SILENT);
  const subs = (finals?.list ?? []).map((r) => { const f = finals!.final(r.po_id); return { r, f, st: stageOf(r, f, finals!.bills, over.has(r.project_id) || projects.of(r.project_id)?.is_active === false, today) }; }).filter((x) => x.st === 'ready' || (x.st === 'release' && !x.f!.release_id));
  return [
    { key: 'ekstre-acik', group: tx('Finance'), level: 'a', title: tx('The bank and our books differ'), owner: tx('Accounting'), why: tx('A charge, a refund or a collection is missing in our books, or no statement was loaded.'), rows: bank.map(({ a, old, silent }) => ({ label: a.name, sub: [old.length && tx('{n} lines of the bank are open for more than a week', { n: old.length }), silent > SILENT && tx('last statement {d}', { d: fmtDay(a.to_on) })].filter(Boolean).join(' · '), href: `/app/accounting/statements?a=${a.id}`, when: old.length ? old.at(-1)!.on_day : a.to_on })) },
    { key: 'alacak-takip', group: tx('Finance'), level: 'r', title: tx('A late client has to be called or written to'), owner: tx('Accounting'), why: tx('A promise was not kept, or the next reminder is due.'), rows: clients.rows.filter((x) => x.n.now).map(({ r, n }) => ({ label: r.name, sub: `${r.cur.filter((c) => c.late > 0).map((c) => `${fmtMoney(c.late)} ${c.currency}`).join(' + ')} · ${nextText(n)}`, href: `/app/accounting/follow-up?id=${r.party_id}`, when: n.on })) },
    { key: 'kesin-hesap', group: tx('Finance'), level: 'a', title: tx('A subcontract can be closed'), owner: tx('Cost control'), why: tx('The work is done or the defects period is over; without a final account the guarantees and the retention stay open.'), rows: subs.map(({ r, f, st }) => ({ label: `${r.number} · ${r.vendor ?? ''}`, sub: st === 'ready' ? tx('{p} of the contract is done, no final account yet', { p: pctText(fmtNum(doneOf(r), 0)) }) : tx('the defects period ended on {d}: give the retention back', { d: fmtDay(f!.defects_until) }), href: `/app/cost/final-accounts?id=${r.po_id}`, when: st === 'ready' ? r.last_on : f!.defects_until })) },
  ];
}
