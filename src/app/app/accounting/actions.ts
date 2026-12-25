'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { bool, moneyIn, num, str } from '@/lib/form';
import { dbMessage } from '@/lib/accounting';
import { tx } from '@/lib/tx';

const R = (...p: string[]) => p.forEach((x) => revalidatePath(x));
const must = (e: any, what: string) => { if (e) fail(dbMessage(e, what)); };

// ───────── Journal entry ─────────
export async function createJournal(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.from('acc_journals')
    .insert({ entry_date: str(f, 'entry_date'), description: str(f, 'description'), kind: str(f, 'kind') === 'opening' ? 'opening' : 'manual' })
    .select('id').single();
  must(error, tx('open entry'));
  redirect(`/app/accounting/entries/${data!.id}`);
}

export async function addJournalLine(f: FormData) {
  const { supabase } = await requireActive();
  const journal_id = str(f, 'journal_id')!;
  const d = moneyIn(f, 'debit') ?? 0, c = moneyIn(f, 'credit') ?? 0;
  if (Number.isNaN(d) || Number.isNaN(c)) fail(tx('Could not read the amount; example: 1.234,56'));
  if ((d > 0) === (c > 0)) fail(tx('A line takes either a debit or a credit (one of them zero).'));
  const code = str(f, 'account_code');
  const { data: a } = await supabase.from('acc_accounts').select('id').eq('code', code ?? '').maybeSingle();
  if (!a) fail(tx('Account not found: {a}', { a: code ?? '—' }));
  const cur = str(f, 'currency') ?? 'TRY';
  const { error } = await supabase.from('acc_journal_lines').insert({
    journal_id, account_id: a!.id, party_id: str(f, 'party_id'), project_id: str(f, 'project_id'), wps_code: str(f, 'wps_code'),
    description: str(f, 'description'), debit: d, credit: c, currency: cur,
    fx_rate: cur === 'TRY' ? 1 : num(f, 'fx_rate') ?? 1, amount_fc: cur === 'TRY' ? null : moneyIn(f, 'amount_fc'),
  });
  must(error, tx('entry line'));
  R(`/app/accounting/entries/${journal_id}`);
}

export async function deleteJournalLine(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('acc_journal_lines').delete().eq('id', str(f, 'id')!);
  must(error, tx('delete entry line'));
  R(`/app/accounting/entries/${str(f, 'journal_id')}`);
}

export async function postJournal(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { error } = await supabase.from('acc_journals').update({ status: 'posted' }).eq('id', id);
  must(error, tx('post entry'));
  R(`/app/accounting/entries/${id}`, '/app/accounting/entries', '/app/accounting');
}

export async function deleteJournal(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('acc_journals').delete().eq('id', str(f, 'id')!).eq('status', 'draft');
  must(error, tx('delete draft entry'));
  redirect('/app/accounting/entries');
}

export async function reverseJournal(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.rpc('acc_reverse_journal', { p_id: str(f, 'id'), p_date: str(f, 'date'), p_note: str(f, 'note') });
  must(error, tx('reversal entry'));
  redirect(`/app/accounting/entries/${data}`);
}

// ───────── Chart of accounts and rules ─────────
export async function saveAccount(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const row: any = { name: str(f, 'name'), party_mode: str(f, 'party_mode') ?? 'none', is_active: id ? bool(f, 'is_active') : true };
  if (!id) { row.code = str(f, 'code'); row.allow_sub = true; }
  const { error } = id ? await supabase.from('acc_accounts').update(row).eq('id', id) : await supabase.from('acc_accounts').insert(row);
  must(error, tx('chart of accounts'));
  R('/app/accounting/chart-of-accounts');
}

export async function saveRule(f: FormData) {
  const { supabase } = await requireActive();
  const { data: a } = await supabase.from('acc_accounts').select('id').eq('code', str(f, 'account_code') ?? '').maybeSingle();
  if (!a) fail(tx('Account not found: {a}', { a: str(f, 'account_code') ?? '—' }));
  const { error } = await supabase.from('acc_posting_rules').update({ account_id: a!.id }).eq('rule_key', str(f, 'rule_key')!);
  must(error, tx('posting rule'));
  R('/app/accounting/chart-of-accounts');
}

export async function installChart() {
  const { supabase } = await requireActive();
  must((await supabase.rpc('acc_install_chart')).error, tx('chart of accounts'));
  R('/app/accounting/chart-of-accounts');
}

export async function postMissing() {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.rpc('acc_post_missing');
  must(error, tx('missing entries'));
  const t = ((data ?? []) as any[]).reduce((a, r) => ({ p: a.p + r.posted, s: a.s + r.skipped }), { p: 0, s: 0 });
  R('/app/accounting', '/app/accounting/entries');
  redirect(`/app/accounting/chart-of-accounts?ok=${encodeURIComponent(tx('{a} records posted{b}.', { a: t.p, b: t.s ? tx(', {a} records skipped (closed period or missing rate)', { a: t.s }) : '' }))}`);
}

// ───────── Period ─────────
export async function openYear(f: FormData) {
  const { supabase } = await requireActive();
  must((await supabase.rpc('acc_open_year', { p_year: num(f, 'year') })).error, tx('open fiscal year'));
  R('/app/accounting/periods');
}

export async function closeYear(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.rpc('acc_close_year', { p_year: num(f, 'year') });
  must(error, tx('year-end closing'));
  redirect(`/app/accounting/entries/${data}`);
}

export async function setPeriod(f: FormData) {
  const { supabase } = await requireActive();
  const t = str(f, 'table') === 'year' ? 'acc_fiscal_years' : 'acc_periods';
  const to = str(f, 'to') === 'open' ? 'open' : 'closed';
  const { data, error } = await supabase.from(t).update({ status: to, ...(to === 'open' ? { reopen_reason: str(f, 'reason') } : {}) }).eq('id', str(f, 'id')!).select('id');
  must(error, to === 'open' ? tx('reopen period') : tx('close period'));
  if (!data?.length) fail(tx('No permission: period.'));
  R('/app/accounting/periods', '/app/accounting/month-end');
}

// ───────── Account ─────────
export async function saveParty(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const row: any = {
    name: str(f, 'name'), kind: str(f, 'kind') ?? 'customer', tax_no: str(f, 'tax_no'), tax_office: str(f, 'tax_office'), address: str(f, 'address'),
    email: str(f, 'email'), phone: str(f, 'phone'), iban: str(f, 'iban'), payment_days: num(f, 'payment_days'), vendor_id: str(f, 'vendor_id'),
    note: str(f, 'note'), ...(id ? { is_active: bool(f, 'is_active') } : { code: str(f, 'code') }),
  };
  if (!row.name) fail(tx('Account name is required.'));
  const { data, error } = id ? await supabase.from('acc_parties').update(row).eq('id', id).select('id').single() : await supabase.from('acc_parties').insert(row).select('id').single();
  must(error, tx('account card'));
  R('/app/accounting/accounts');
  redirect(`/app/accounting/accounts/${data!.id}`);
}

/** Link an account to the client contract (the free-text client name is not deleted). */
export async function setContractParty(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('fin_prime_contracts').update({ party_id: str(f, 'party_id') }).eq('id', str(f, 'contract_id')!);
  must(error, tx('link account to contract'));
  R(`/app/cost/client-payments/${str(f, 'billing_id')}`);
}

// ───────── Bank / cash ─────────
export async function saveCashAccount(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const row: any = { name: str(f, 'name'), bank_name: str(f, 'bank_name'), branch: str(f, 'branch'), iban: str(f, 'iban'), is_default: bool(f, 'is_default') };
  if (!id) { row.kind = str(f, 'kind') === 'cash' ? 'cash' : 'bank'; row.currency = str(f, 'currency') ?? 'TRY'; }
  else row.is_active = bool(f, 'is_active');
  const { error } = id ? await supabase.from('acc_cash_accounts').update(row).eq('id', id) : await supabase.from('acc_cash_accounts').insert(row);
  must(error, tx('bank / cash account'));
  R('/app/accounting/bank', '/app/accounting');
}

// ───────── Sales invoice ─────────
export async function saveSalesInvoice(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const net = moneyIn(f, 'net_amount') ?? 0, pct = num(f, 'vat_pct') ?? 20;
  if (Number.isNaN(net) || net <= 0) fail(tx('Enter the invoice amount (excl. VAT).'));
  const vat = Math.round(net * pct) / 100;
  const whRatio = num(f, 'vat_wh_ratio') ?? 0;
  const row = {
    party_id: str(f, 'party_id'), project_id: str(f, 'project_id'), invoice_date: str(f, 'invoice_date'), due_date: str(f, 'due_date'),
    currency: str(f, 'currency') ?? 'TRY', description: str(f, 'description'), net_amount: net, vat_pct: pct, vat_amount: vat,
    vat_withheld: Math.round(vat * whRatio * 100) / 100, withholding: moneyIn(f, 'withholding') ?? 0, retention: moneyIn(f, 'retention') ?? 0,
    advance_recovery: moneyIn(f, 'advance_recovery') ?? 0, other_deductions: moneyIn(f, 'other_deductions') ?? 0,
    ...(id ? {} : { status: str(f, 'issue') ? 'issued' : 'draft' }),
  };
  if (!row.party_id) fail(tx('Select an account.'));
  const { data, error } = id ? await supabase.from('acc_sales_invoices').update(row).eq('id', id).select('id').single() : await supabase.from('acc_sales_invoices').insert(row).select('id').single();
  must(error, tx('sales invoice'));
  R('/app/accounting/sales');
  redirect(`/app/accounting/sales/${data!.id}`);
}

export async function setSalesStatus(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, to = str(f, 'to');
  const patch = to === 'cancelled' ? { status: 'cancelled', cancel_reason: str(f, 'reason') } : { status: 'issued' };
  const { error } = await supabase.from('acc_sales_invoices').update(patch).eq('id', id);
  must(error, tx('sales invoice'));
  R(`/app/accounting/sales/${id}`, '/app/accounting/sales');
}

export async function deleteSalesDraft(f: FormData) {
  const { supabase } = await requireActive();
  must((await supabase.from('acc_sales_invoices').delete().eq('id', str(f, 'id')!).eq('status', 'draft')).error, tx('delete draft invoice'));
  redirect('/app/accounting/sales');
}

/** Sales invoice from a client progress payment (after client approval). */
export async function invoiceFromBilling(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.rpc('acc_invoice_from_billing', { p_billing: str(f, 'billing_id'), p_date: str(f, 'date') });
  must(error, tx('sales invoice'));
  R(`/app/cost/client-payments/${str(f, 'billing_id')}`, '/app/accounting/sales');
  redirect(`/app/accounting/sales/${data}`);
}

// ───────── Collection ─────────
export async function addReceipt(f: FormData) {
  const { supabase } = await requireActive();
  const amount = moneyIn(f, 'amount');
  if (!amount || Number.isNaN(amount) || amount <= 0) fail(tx('Enter the collection amount.'));
  const inv = str(f, 'sales_invoice_id');
  let party = str(f, 'party_id'), currency = str(f, 'currency') ?? 'TRY';
  if (inv) {
    const { data: s } = await supabase.from('acc_sales_invoices').select('party_id, currency').eq('id', inv).maybeSingle();
    if (!s) fail(tx('Invoice not found.'));
    party = s!.party_id; currency = s!.currency;
  }
  if (!party) fail(tx('Select an account.'));
  const { error } = await supabase.from('acc_receipts').insert({
    kind: inv ? 'invoice' : str(f, 'kind') === 'advance' ? 'advance' : 'on_account', party_id: party, sales_invoice_id: inv,
    cash_account_id: str(f, 'cash_account_id'), received_on: str(f, 'received_on'), amount, currency, note: str(f, 'note'),
  });
  must(error, 'tahsilat');
  R('/app/accounting/collections', '/app/accounting/sales', '/app/accounting');
  if (inv) R(`/app/accounting/sales/${inv}`);
}

export async function cancelReceipt(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('acc_receipts').update({ status: 'cancelled', cancel_reason: str(f, 'reason') }).eq('id', str(f, 'id')!);
  must(error, tx('collection cancel'));
  R('/app/accounting/collections', '/app/accounting/sales');
}
