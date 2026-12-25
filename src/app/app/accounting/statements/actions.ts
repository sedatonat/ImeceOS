'use server';
import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { moneyIn, str } from '@/lib/form';
import { fmtDay, fmtMoney } from '@/lib/format';
import { notNumber } from '@/lib/number';
import { readStatement, total, type BankFile } from '@/lib/statement';
import { ruleFor } from '@/lib/statement-match';
import { loadBankAccounts, loadLeft, loadRules } from '@/lib/statement-server';
import { tx } from '@/lib/tx';

const HERE = '/app/accounting/statements';
const again = () => { revalidatePath(HERE); revalidatePath('/app/accounting', 'layout'); };

/** Takes a file of the bank as it is. The balances of the file have to fit its lines; without balances in the file the typed ones have to. */
export async function loadFile(f: FormData) {
  const { supabase } = await requireActive();
  const file = f.get('file') as File | null, accounts = await loadBankAccounts(supabase);
  if (!file || !file.size) fail(tx('Select a file.'));
  if (file.size > 8_000_000) fail(tx('The file is too large. Choose a smaller file.'));
  const raw = Buffer.from(await file.arrayBuffer()); let x: BankFile;
  try { x = readStatement(file.name, raw); } catch (e) { fail(e instanceof Error && e.message !== 'not a spreadsheet' ? e.message : tx('The file could not be read. Save it as an Excel workbook (.xlsx).')); }
  const { data: cash } = x!.iban ? await supabase.from('acc_cash_accounts').select('id, iban').eq('kind', 'bank').not('iban', 'is', null).limit(200) : { data: null };
  const known = cash?.find((c) => c.iban.replace(/\s/g, '') === x.iban), a = accounts.find((c) => c.id === (known?.id ?? str(f, 'account')));
  if (!a) fail(tx('Choose the bank account of this file.'));
  if (x!.currency && x!.currency !== a.currency) fail(tx('The file is in {a}, the account {n} is kept in {b}.', { a: x!.currency, n: a.name, b: a.currency }));
  for (const k of ['opening', 'closing']) if (str(f, k) && moneyIn(f, k) === null) fail(notNumber(str(f, k)));
  // Without balances in the file: the start is where the last statement of this account ended, the end is what the bank's website shows.
  const sum = total(x!.lines), end = x!.closing ?? moneyIn(f, 'closing'), start = x!.opening ?? moneyIn(f, 'opening') ?? (a.to_on && a.to_on < x!.from ? a.closing : null);
  if (end === null) fail(tx('This file holds no balance. Enter the balance at the end as the bank shows it.'));
  if (start === null && x!.closing === null) fail(tx('This is the first statement of the account. Enter the balance at the start as well.'));
  const { data, error } = await supabase.rpc('acc_statement_add', { p: { account: a.id, from: a.to_on && a.to_on < x!.from && start === a.closing ? new Date(Date.parse(a.to_on) + 864e5).toISOString().slice(0, 10) : x!.from, to: x!.to, opening: start ?? Math.round((end - sum) * 100) / 100, closing: end, file: file.name, hash: createHash('sha256').update(raw).digest('hex').slice(0, 64), lines: x!.lines } });
  if (error) fail(error);
  again();
  ok(tx('{n} lines loaded until {d}, {m} of them found in our books.', { n: data.lines, d: fmtDay(x!.to), m: data.matched }), `${HERE}?a=${a.id}`);
}
/** The bank's line becomes a voucher; its words can be kept for the next months. */
export async function bookLine(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('acc_statement_book', { p_line: str(f, 'id'), p: { account: str(f, 'account'), party: str(f, 'party'), project: str(f, 'project'), text: str(f, 'text'), words: f.get('keep') ? str(f, 'words') : null, on: str(f, 'on') } });
  if (error) fail(error);
  again();
  redirect(str(f, 'back') ?? HERE);
}
/** Every open line one of our rules knows, in one go. */
export async function bookKnown() {
  const { supabase } = await requireActive();
  const accounts = await loadBankAccounts(supabase), [lines, rules] = await Promise.all([loadLeft(supabase, accounts), loadRules(supabase)]); let n = 0;
  for (const l of lines) {
    const r = ruleFor(l, rules);
    if (!r) continue;
    const { error } = await supabase.rpc('acc_statement_book', { p_line: l.id, p: { account: r.account_id, party: r.party_id, text: r.says } });
    if (error) { again(); fail(`${tx('{n} vouchers written, then it stopped at “{l}”.', { n, l: l.text })} ${error.message}`); }
    n++;
  }
  again();
  ok(tx('{n} vouchers written.', { n }));
}
export async function receiveLine(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('acc_statement_receive', { p_line: str(f, 'id'), p: { invoice: str(f, 'invoice'), party: str(f, 'party'), kind: str(f, 'kind'), note: str(f, 'note'), on: str(f, 'on') } });
  if (error) fail(error);
  again(); revalidatePath('/app/accounting/collections'); revalidatePath('/app/accounting/sales');
  redirect(str(f, 'back') ?? HERE);
}
export async function linkLine(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('acc_statement_link', { p_line: str(f, 'id'), p_entries: f.getAll('entry').map(String).filter(Boolean) });
  if (error) fail(error);
  again();
  redirect(str(f, 'back') ?? HERE);
}
export async function unlinkLine(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('acc_statement_unlink', { p_line: str(f, 'id') });
  if (error) fail(error);
  again();
}
export async function noteLine(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('acc_statement_note', { p_line: str(f, 'id'), p_note: str(f, 'note') });
  if (error) fail(error);
  again();
}
export async function undoFile(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.rpc('acc_statement_undo', { p_id: str(f, 'id'), p_reason: str(f, 'reason') });
  if (error) fail(error);
  again();
  ok(tx('The statement was taken back with its {n} lines.', { n: data }));
}
export async function addRule(f: FormData) {
  const { supabase } = await requireActive();
  const words = str(f, 'words'), code = str(f, 'account');
  if (!words || words.length < 3) fail(tx('Enter at least three letters the bank always writes.'));
  const { data: a } = await supabase.from('acc_accounts').select('id').eq('code', code ?? '').eq('is_postable', true).maybeSingle();
  if (!a) fail(tx('Choose the account of the other side.'));
  const { error } = await supabase.from('acc_statement_rules').insert({ words, side: str(f, 'side'), account_id: a!.id, party_id: str(f, 'party'), says: str(f, 'says') });
  if (error) fail(error.code === '23505' ? tx('There is already a rule with these words.') : error);
  again();
}
export async function dropRule(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('acc_statement_rules').delete().eq('id', str(f, 'id')!);
  if (error) fail(error);
  again();
}
export async function tryAgain() {
  const { supabase } = await requireActive();
  const accounts = await loadBankAccounts(supabase); let n = 0;
  for (const a of accounts.filter((x) => x.to_on)) { const { data, error } = await supabase.rpc('acc_statement_again', { p_account: a.id }); if (error) fail(error); n += Number(data); }
  again();
  ok(n ? tx('{n} more lines were found in our books.', { n }) : tx('Nothing new fits.'));
}
