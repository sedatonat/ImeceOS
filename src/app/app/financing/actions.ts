'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { todayIst } from '@/lib/day';
import { fail, ok } from '@/lib/fail';
import { planOf, USE_KINDS, type Due, type LimitKind, type Loan } from '@/lib/financing';
import { between, bool, moneyIn, num, str } from '@/lib/form';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const refresh = () => { revalidatePath('/app/financing', 'layout'); revalidatePath('/app/cost/cash-weeks'); };
/** A row rule that lets nothing through returns no row and no error: say so. */
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };
const back = (f: FormData, to: string) => { const v = str(f, 'back'); return v && /^\/app\/financing(\/|\?|$)/.test(v) ? v : to; };
const text = <K extends string>(f: FormData, ...keys: K[]) => Object.fromEntries(keys.map((k) => [k, str(f, k)])) as Record<K, string | null>;
const dues = (f: FormData): Due[] => { try { const p = JSON.parse(String(f.get('dues') ?? '[]')); return Array.isArray(p) ? p.map((r) => ({ due_on: String(r.due_on ?? '').slice(0, 10), principal: Number(r.principal), interest: Number(r.interest), tax: Number(r.tax), fee: Number(r.fee) })) : []; } catch { return []; } };

// ── Banks and limits ──
export async function saveBank(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), row = { ...text(f, 'name', 'contact', 'phone', 'note'), kind: str(f, 'kind') ?? 'bank', is_active: !bool(f, 'gone') };
  if (!row.name) fail(tx('Enter the name of the bank.'));
  const kinds: LimitKind[] = ['all', ...USE_KINDS], typed = kinds.map((kind) => ({ kind, amount: between(f, `amount_${kind}`, tx('Limit'), 0), currency: str(f, `currency_${kind}`) ?? 'TRY', valid_until: str(f, `until_${kind}`) }));
  const { data, error } = await (id ? supabase.from('fn_banks').update(row).eq('id', id).select('id') : supabase.from('fn_banks').insert(row).select('id'));
  must({ data, error });
  const bank = data![0].id as string, keep = typed.filter((t) => t.amount), gone = typed.filter((t) => !t.amount).map((t) => t.kind);
  if (keep.length) must(await supabase.from('fn_limits').upsert(keep.map((t) => ({ ...t, bank_id: bank, updated_by: user.id, updated_at: new Date().toISOString() })), { onConflict: 'bank_id,kind' }).select('id'));
  if (id && gone.length) { const { error: e } = await supabase.from('fn_limits').delete().eq('bank_id', bank).in('kind', gone); if (e) fail(e.message); }
  await audit(supabase, user, 'fn_bank', bank, { limits: keep.map((t) => `${t.kind} ${t.amount} ${t.currency}`) });
  refresh();
  ok(tx('Saved'), '/app/financing');
}

// ── Something money is needed for ──
export async function saveNeed(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id'), row = { ...text(f, 'title', 'project_id', 'needed_on', 'note'), currency: str(f, 'currency') ?? 'TRY', amount: moneyIn(f, 'amount') };
  if (!row.title || !row.amount) fail(tx('Enter what the money is for and how much.'));
  const r = await (id ? supabase.from('fn_needs').update(row).eq('id', id).select('id') : supabase.from('fn_needs').insert(row).select('id'));
  must(r);
  refresh();
  ok(tx('Saved'), `/app/financing/offers?need=${r.data![0].id}`);
}
export async function dropNeed(f: FormData) {
  const { supabase } = await requireActive();
  must(await supabase.from('fn_needs').delete().eq('id', str(f, 'id')!).select('id'));
  refresh();
  ok(tx('Deleted.'), '/app/financing/offers');
}

// ── Loans, leases and offers ──
export async function saveLoan(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), need = str(f, 'need_id');
  const p = { ...text(f, 'bank_id', 'kind', 'title', 'number', 'project_id', 'currency', 'rate_per', 'plan', 'start_on', 'account', 'collateral', 'note'), ...(need ? { need_id: need } : {}), amount: moneyIn(f, 'amount'), rate: num(f, 'rate'), every: num(f, 'every'), months: num(f, 'months'), grace: num(f, 'grace') ?? 0, tax_pct: num(f, 'tax_pct') ?? 0, fee: moneyIn(f, 'fee') ?? 0, floating: bool(f, 'floating'), running: bool(f, 'running') };
  const { data, error } = await supabase.rpc('fn_loan_save', { p_id: id, p, p_plan: dues(f) });
  if (error) fail(error.message);
  await audit(supabase, user, 'fn_loan', String(data), { title: p.title, amount: p.amount, currency: p.currency });
  if (!need && !p.running && !id) { const { error: e } = await supabase.rpc('fn_choose', { p_loan: data }); if (e) { refresh(); fail(tx('Entered as an offer. Somebody who may choose offers has to accept it.')); } }
  refresh();
  ok(tx('Saved'), need ? `/app/financing/offers?need=${need}` : `/app/financing/loans?id=${data}`);
}
export async function saveLoanNote(f: FormData) {
  const { supabase } = await requireActive(), { error } = await supabase.rpc('fn_loan_note', { p_id: str(f, 'id'), p: text(f, 'title', 'number', 'project_id', 'collateral', 'note', 'account') });
  if (error) fail(error.message);
  refresh();
  ok(tx('Saved'), back(f, '/app/financing/loans'));
}
export async function choose(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, again = bool(f, 'again');
  const { error } = await supabase.rpc('fn_choose', { p_loan: id, p_back: again });
  if (error) fail(error.message);
  await audit(supabase, user, again ? 'fn_unchoose' : 'fn_choose', id, {});
  refresh();
  ok(again ? tx('The offers are open again.') : tx('The offer is chosen. The money stands in the weekly cash until it comes.'), again ? back(f, '/app/financing/offers') : `/app/financing/loans?id=${id}`);
}
export async function moneyCame(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, on = str(f, 'on') ?? todayIst();
  const { data } = await supabase.from('fn_loans').select('amount, rate, rate_per, plan, every, months, grace, tax_pct, start_on').eq('id', id).maybeSingle(), l = data as Loan | null;
  if (!l) fail(tx('Record not found'));
  // Every day of the plan hangs on the day the money came; a table of the bank itself is left as it is.
  const plan = on !== l!.start_on && l!.plan !== 'own' ? planOf({ ...l!, amount: Number(l!.amount), rate: Number(l!.rate), tax_pct: Number(l!.tax_pct), start_on: on }) : [];
  const { error } = await supabase.rpc('fn_loan_money', { p_loan: id, p: { on, account: str(f, 'account'), book: !bool(f, 'booked'), plan } });
  if (error) fail(error.message);
  await audit(supabase, user, 'fn_loan_money', id, { on });
  refresh();
  ok(tx('The money is entered.'), back(f, '/app/financing/loans'));
}
const step = async (f: FormData, fn: string, args: Record<string, unknown>, done: string, to = '/app/financing/loans') => {
  const { supabase, user } = await requireActive(), { error } = await supabase.rpc(fn, args);
  if (error) fail(error.message);
  await audit(supabase, user, fn, String(Object.values(args)[0]), {});
  refresh();
  ok(done, back(f, to));
};
export const undoMoney = async (f: FormData) => step(f, 'fn_loan_money_undo', { p_loan: str(f, 'id') }, tx('Taken back.'));
export const payDue = async (f: FormData) => { const n = { interest: moneyIn(f, 'interest'), tax: moneyIn(f, 'tax'), fee: moneyIn(f, 'fee') }; return step(f, 'fn_due_pay', { p_due: str(f, 'due'), p: { on: str(f, 'on'), account: str(f, 'account'), book: !bool(f, 'booked'), ...n } }, tx('The instalment is paid.')); };
export const undoDue = async (f: FormData) => step(f, 'fn_due_undo', { p_due: str(f, 'due') }, tx('Taken back.'));
export const linkInvoice = async (f: FormData) => step(f, 'fn_due_invoice', { p_due: str(f, 'due'), p_invoice: str(f, 'invoice_id') }, tx('Saved'));
export const replan = async (f: FormData) => { const rate = num(f, 'rate'); return step(f, 'fn_replan', { p_loan: str(f, 'id'), p: { rate, note: str(f, 'note') }, p_plan: dues(f) }, tx('The rest of the plan is written anew.')); };
export const dropLoan = async (f: FormData) => step(f, 'fn_loan_drop', { p_loan: str(f, 'id') }, tx('Deleted.'));

// ── Letters of credit ──
export async function saveLetter(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), po = str(f, 'po_id');
  const row = { ...text(f, 'bank_id', 'number', 'goods', 'opened_on', 'ship_by', 'valid_until', 'papers', 'note'), po_id: po, vendor_id: str(f, 'vendor_id'), project_id: str(f, 'project_id'), currency: str(f, 'currency') ?? 'USD', amount: moneyIn(f, 'amount'), over_pct: between(f, 'over_pct', tx('Tolerance'), 0, 20) ?? 0, present_days: between(f, 'present_days', tx('Days to present the documents'), 1, 120) ?? 21, pay_days: between(f, 'pay_days', tx('Paid after'), 0, 720) ?? 0, status: str(f, 'status') ?? 'asked' };
  if (!row.bank_id || !row.amount) fail(tx('Enter the bank and the amount.'));
  if (row.status === 'open' && (!row.opened_on || !row.valid_until)) fail(tx('An open letter of credit needs the day it was opened and the day it ends.'));
  if (row.ship_by && row.valid_until && row.valid_until < row.ship_by) fail(tx('It ends before the last day of shipment.'));
  if (po) { const { data } = await supabase.from('po').select('vendor_id, project_id').eq('id', po).maybeSingle(); if (data) { row.vendor_id = data.vendor_id; row.project_id = data.project_id; } }
  const r = await (id ? supabase.from('fn_letters').update({ ...row, updated_by: user.id, updated_at: new Date().toISOString() }).eq('id', id).select('id') : supabase.from('fn_letters').insert(row).select('id'));
  must(r);
  refresh(); if (po) revalidatePath(`/app/orders/${po}`);
  ok(tx('Saved'), `/app/financing/letters?id=${r.data![0].id}`);
}
export async function closeLetter(f: FormData) {
  const { supabase } = await requireActive();
  must(await supabase.from('fn_letters').update({ status: str(f, 'status') }).eq('id', str(f, 'id')!).select('id'));
  refresh();
  ok(tx('Saved'), back(f, '/app/financing/letters'));
}
export const saveDraw = async (f: FormData) => { const amount = moneyIn(f, 'amount'); return step(f, 'fn_draw_save', { p_letter: str(f, 'id'), p: { ...text(f, 'on', 'pay_on', 'invoice_id', 'remark'), id: str(f, 'draw'), amount } }, tx('Saved'), '/app/financing/letters'); };
export const payDraw = async (f: FormData) => step(f, 'fn_draw_pay', { p_draw: str(f, 'draw'), p: { on: str(f, 'on'), account: str(f, 'account') } }, tx('The payment is entered.'), '/app/financing/letters');
export const undoDraw = async (f: FormData) => step(f, 'fn_draw_undo', { p_draw: str(f, 'draw') }, tx('Taken back.'), '/app/financing/letters');
export const dropDraw = async (f: FormData) => step(f, 'fn_draw_drop', { p_draw: str(f, 'draw') }, tx('Deleted.'), '/app/financing/letters');
