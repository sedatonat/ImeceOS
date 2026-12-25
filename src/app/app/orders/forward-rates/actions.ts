'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { parseSheet } from '@/lib/sheet';
import { readRates } from '@/lib/forward-rates';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

const PAGE = '/app/orders/forward-rates';
const code = (f: FormData, k: string) => (str(f, k) ?? '').toUpperCase() || null;

export async function saveForwardRate(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const row = { stock_code: str(f, 'stock_code'), po_id: str(f, 'po_id'), rate_date: str(f, 'rate_date') ?? todayIst(), from_currency: code(f, 'from_currency'), to_currency: code(f, 'to_currency'), rate: num(f, 'rate') };
  const { data, error } = id ? await supabase.from('forward_rates').update(row).eq('id', id).select('id') : await supabase.from('forward_rates').insert(row).select('id');
  if (error) fail(error.message);
  if (!data?.length) fail(tx('The record was not saved: you may not have permission.'));
  revalidatePath(PAGE);
  ok(tx('Rate saved.'), PAGE);
}

/** One row per order line stock code; the rate is typed afterwards. */
export async function addRatesFromPo(f: FormData) {
  const { supabase, user } = await requireActive();
  const po_id = str(f, 'po_id'), to = code(f, 'to_currency');
  if (!po_id || !to) fail(tx('Choose an order and the target currency.'));
  const [{ data: po }, { data: lines }, { data: have }] = await Promise.all([
    supabase.from('po').select('number, currency').eq('id', po_id).single(),
    supabase.from('po_lines_r').select('stock_code').eq('po_id', po_id).eq('deleted', false),
    supabase.from('forward_rates').select('stock_code').eq('po_id', po_id).eq('to_currency', to),
  ]);
  const skip = new Set((have ?? []).map((x) => x.stock_code ?? ''));
  const codes = Array.from(new Set((lines ?? []).map((l) => l.stock_code ?? ''))).filter((c) => !skip.has(c));
  if (!codes.length) fail(tx('Nothing to add: the lines of this order are already listed.'));
  const { error } = await supabase.from('forward_rates').insert(codes.map((c) => ({ po_id, stock_code: c || null, from_currency: po!.currency, to_currency: to })));
  if (error) fail(error.message);
  await audit(supabase, user, 'forward_rates_from_po', po!.number, { rows: codes.length });
  revalidatePath(PAGE);
  ok(tx('{n} rows added; type their rates.', { n: codes.length }), PAGE);
}

export async function uploadForwardRates(f: FormData) {
  const { supabase, user } = await requireActive();
  const file = f.get('file');
  if (!(file instanceof File) || !file.size) fail(tx('Choose a file.'));
  const rows = parseSheet(await (file as File).text());
  if (rows.length > 2001) fail(tx('At most 2000 rows can be uploaded at once.'));
  const { data: org } = await supabase.rpc('current_org');
  const { data: may } = await supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.forward_rates.import' });
  if (!may) fail(tx('You are not authorised for this action. If you need it, ask your administrator to add it to your role.'));
  const numbers = Array.from(new Set(rows.slice(1).map((r) => (r[1] ?? '').trim()).filter(Boolean)));
  const { data: pos } = numbers.length ? await supabase.from('po').select('id, number').in('number', numbers) : { data: [] as any[] };
  const { records, errors } = readRates(rows, new Map((pos ?? []).map((p) => [p.number, p.id])));
  if (errors.length) fail(errors.slice(0, 5).join(' '));
  if (!records.length) fail(tx('Nothing to save.'));
  const { error } = await supabase.from('forward_rates').insert(records);
  if (error) fail(error.message);
  await audit(supabase, user, 'forward_rates_upload', 'forward_rates', { rows: records.length });
  revalidatePath(PAGE);
  ok(tx('{n} rows loaded.', { n: records.length }), PAGE);
}
