'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, num, bool } from '@/lib/form';
import { dbMessage } from '@/lib/accounting';

const R = (...p: string[]) => p.forEach((x) => revalidatePath(x));
const must = (e: any, what: string) => { if (e) fail(dbMessage(e, what)); };

// ───────── Yevmiye fişi ─────────
export async function createJournal(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.from('acc_journals')
    .insert({ entry_date: str(f, 'entry_date'), description: str(f, 'description'), kind: str(f, 'kind') === 'opening' ? 'opening' : 'manual' })
    .select('id').single();
  must(error, 'fiş aç');
  redirect(`/app/accounting/entries/${data!.id}`);
}

export async function addJournalLine(f: FormData) {
  const { supabase } = await requireActive();
  const journal_id = str(f, 'journal_id')!;
  const d = num(f, 'debit') ?? 0, c = num(f, 'credit') ?? 0;
  if (Number.isNaN(d) || Number.isNaN(c)) fail('Tutar okunamadı; örnek: 1.234,56');
  if ((d > 0) === (c > 0)) fail('Satırda ya borç ya alacak yazılır (biri sıfır).');
  const code = str(f, 'account_code');
  const { data: a } = await supabase.from('acc_accounts').select('id').eq('code', code ?? '').maybeSingle();
  if (!a) fail(`Hesap bulunamadı: ${code ?? '—'}`);
  const cur = str(f, 'currency') ?? 'TRY';
  const { error } = await supabase.from('acc_journal_lines').insert({
    journal_id, account_id: a!.id, party_id: str(f, 'party_id'), project_id: str(f, 'project_id'), wps_code: str(f, 'wps_code'),
    description: str(f, 'description'), debit: d, credit: c, currency: cur,
    fx_rate: cur === 'TRY' ? 1 : num(f, 'fx_rate') ?? 1, amount_fc: cur === 'TRY' ? null : num(f, 'amount_fc'),
  });
  must(error, 'fiş satırı');
  R(`/app/accounting/entries/${journal_id}`);
}

export async function deleteJournalLine(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('acc_journal_lines').delete().eq('id', str(f, 'id')!);
  must(error, 'fiş satırı sil');
  R(`/app/accounting/entries/${str(f, 'journal_id')}`);
}

export async function postJournal(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { error } = await supabase.from('acc_journals').update({ status: 'posted' }).eq('id', id);
  must(error, 'fiş kesinleştir');
  R(`/app/accounting/entries/${id}`, '/app/accounting/entries', '/app/accounting');
}

export async function deleteJournal(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('acc_journals').delete().eq('id', str(f, 'id')!).eq('status', 'draft');
  must(error, 'taslak fiş sil');
  redirect('/app/accounting/entries');
}

export async function reverseJournal(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.rpc('acc_reverse_journal', { p_id: str(f, 'id'), p_date: str(f, 'date'), p_note: str(f, 'note') });
  must(error, 'ters kayıt');
  redirect(`/app/accounting/entries/${data}`);
}

// ───────── Hesap planı ve kurallar ─────────
export async function saveAccount(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const row: any = { name: str(f, 'name'), party_mode: str(f, 'party_mode') ?? 'none', is_active: id ? bool(f, 'is_active') : true };
  if (!id) { row.code = str(f, 'code'); row.allow_sub = true; }
  const { error } = id ? await supabase.from('acc_accounts').update(row).eq('id', id) : await supabase.from('acc_accounts').insert(row);
  must(error, 'hesap planı');
  R('/app/accounting/chart-of-accounts');
}

export async function saveRule(f: FormData) {
  const { supabase } = await requireActive();
  const { data: a } = await supabase.from('acc_accounts').select('id').eq('code', str(f, 'account_code') ?? '').maybeSingle();
  if (!a) fail(`Hesap bulunamadı: ${str(f, 'account_code') ?? '—'}`);
  const { error } = await supabase.from('acc_posting_rules').update({ account_id: a!.id }).eq('rule_key', str(f, 'rule_key')!);
  must(error, 'kayıt kuralı');
  R('/app/accounting/chart-of-accounts');
}

export async function installChart() {
  const { supabase } = await requireActive();
  must((await supabase.rpc('acc_install_chart')).error, 'hesap planı');
  R('/app/accounting/chart-of-accounts');
}

export async function postMissing() {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.rpc('acc_post_missing');
  must(error, 'eksik fişler');
  const t = ((data ?? []) as any[]).reduce((a, r) => ({ p: a.p + r.posted, s: a.s + r.skipped }), { p: 0, s: 0 });
  R('/app/accounting', '/app/accounting/entries');
  redirect(`/app/accounting/chart-of-accounts?ok=${encodeURIComponent(`${t.p} kayıt fişlendi${t.s ? `, ${t.s} kayıt atlandı (kapalı dönem ya da eksik kur)` : ''}.`)}`);
}

// ───────── Dönem ─────────
export async function openYear(f: FormData) {
  const { supabase } = await requireActive();
  must((await supabase.rpc('acc_open_year', { p_year: num(f, 'year') })).error, 'mali yıl aç');
  R('/app/accounting/periods');
}

export async function closeYear(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.rpc('acc_close_year', { p_year: num(f, 'year') });
  must(error, 'yıl sonu kapanışı');
  redirect(`/app/accounting/entries/${data}`);
}

export async function setPeriod(f: FormData) {
  const { supabase } = await requireActive();
  const t = str(f, 'table') === 'year' ? 'acc_fiscal_years' : 'acc_periods';
  const to = str(f, 'to') === 'open' ? 'open' : 'closed';
  const { data, error } = await supabase.from(t).update({ status: to, ...(to === 'open' ? { reopen_reason: str(f, 'reason') } : {}) }).eq('id', str(f, 'id')!).select('id');
  must(error, to === 'open' ? 'dönemi yeniden aç' : 'dönem kapat');
  if (!data?.length) fail('Yetkiniz yok: dönem.');
  R('/app/accounting/periods');
}

// ───────── Cari ─────────
export async function saveParty(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const row: any = {
    name: str(f, 'name'), kind: str(f, 'kind') ?? 'customer', tax_no: str(f, 'tax_no'), tax_office: str(f, 'tax_office'), address: str(f, 'address'),
    email: str(f, 'email'), phone: str(f, 'phone'), iban: str(f, 'iban'), payment_days: num(f, 'payment_days'), vendor_id: str(f, 'vendor_id'),
    note: str(f, 'note'), ...(id ? { is_active: bool(f, 'is_active') } : { code: str(f, 'code') }),
  };
  if (!row.name) fail('Cari adı zorunlu.');
  const { data, error } = id ? await supabase.from('acc_parties').update(row).eq('id', id).select('id').single() : await supabase.from('acc_parties').insert(row).select('id').single();
  must(error, 'cari kart');
  R('/app/accounting/accounts');
  redirect(`/app/accounting/accounts/${data!.id}`);
}

/** İşveren sözleşmesine cari bağla (serbest metin işveren adı silinmez). */
export async function setContractParty(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('fin_prime_contracts').update({ party_id: str(f, 'party_id') }).eq('id', str(f, 'contract_id')!);
  must(error, 'sözleşmeye cari bağla');
  R(`/app/cost/client-payments/${str(f, 'billing_id')}`);
}

// ───────── Banka / kasa ─────────
export async function saveCashAccount(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const row: any = { name: str(f, 'name'), bank_name: str(f, 'bank_name'), branch: str(f, 'branch'), iban: str(f, 'iban'), is_default: bool(f, 'is_default') };
  if (!id) { row.kind = str(f, 'kind') === 'cash' ? 'cash' : 'bank'; row.currency = str(f, 'currency') ?? 'TRY'; }
  else row.is_active = bool(f, 'is_active');
  const { error } = id ? await supabase.from('acc_cash_accounts').update(row).eq('id', id) : await supabase.from('acc_cash_accounts').insert(row);
  must(error, 'banka / kasa hesabı');
  R('/app/accounting/bank', '/app/accounting');
}

// ───────── Satış faturası ─────────
export async function saveSalesInvoice(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const net = num(f, 'net_amount') ?? 0, pct = num(f, 'vat_pct') ?? 20;
  if (Number.isNaN(net) || net <= 0) fail('Fatura tutarını (KDV hariç) yazın.');
  const vat = Math.round(net * pct) / 100;
  const whRatio = num(f, 'vat_wh_ratio') ?? 0;
  const row = {
    party_id: str(f, 'party_id'), project_id: str(f, 'project_id'), invoice_date: str(f, 'invoice_date'), due_date: str(f, 'due_date'),
    currency: str(f, 'currency') ?? 'TRY', description: str(f, 'description'), net_amount: net, vat_pct: pct, vat_amount: vat,
    vat_withheld: Math.round(vat * whRatio * 100) / 100, withholding: num(f, 'withholding') ?? 0, retention: num(f, 'retention') ?? 0,
    advance_recovery: num(f, 'advance_recovery') ?? 0, other_deductions: num(f, 'other_deductions') ?? 0,
    ...(id ? {} : { status: str(f, 'issue') ? 'issued' : 'draft' }),
  };
  if (!row.party_id) fail('Cari seçin.');
  const { data, error } = id ? await supabase.from('acc_sales_invoices').update(row).eq('id', id).select('id').single() : await supabase.from('acc_sales_invoices').insert(row).select('id').single();
  must(error, 'satış faturası');
  R('/app/accounting/sales');
  redirect(`/app/accounting/sales/${data!.id}`);
}

export async function setSalesStatus(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, to = str(f, 'to');
  const patch = to === 'cancelled' ? { status: 'cancelled', cancel_reason: str(f, 'reason') } : { status: 'issued' };
  const { error } = await supabase.from('acc_sales_invoices').update(patch).eq('id', id);
  must(error, 'satış faturası');
  R(`/app/accounting/sales/${id}`, '/app/accounting/sales');
}

export async function deleteSalesDraft(f: FormData) {
  const { supabase } = await requireActive();
  must((await supabase.from('acc_sales_invoices').delete().eq('id', str(f, 'id')!).eq('status', 'draft')).error, 'taslak fatura sil');
  redirect('/app/accounting/sales');
}

/** İşveren hakedişinden satış faturası (işveren onayladıktan sonra). */
export async function invoiceFromBilling(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.rpc('acc_invoice_from_billing', { p_billing: str(f, 'billing_id'), p_date: str(f, 'date') });
  must(error, 'satış faturası');
  R(`/app/cost/client-payments/${str(f, 'billing_id')}`, '/app/accounting/sales');
  redirect(`/app/accounting/sales/${data}`);
}

// ───────── Tahsilat ─────────
export async function addReceipt(f: FormData) {
  const { supabase } = await requireActive();
  const amount = num(f, 'amount');
  if (!amount || Number.isNaN(amount) || amount <= 0) fail('Tahsilat tutarını yazın.');
  const inv = str(f, 'sales_invoice_id');
  let party = str(f, 'party_id'), currency = str(f, 'currency') ?? 'TRY';
  if (inv) {
    const { data: s } = await supabase.from('acc_sales_invoices').select('party_id, currency').eq('id', inv).maybeSingle();
    if (!s) fail('Fatura bulunamadı.');
    party = s!.party_id; currency = s!.currency;
  }
  if (!party) fail('Cari seçin.');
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
  must(error, 'tahsilat iptal');
  R('/app/accounting/collections', '/app/accounting/sales');
}
