'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { between, bool, moneyIn, str } from '@/lib/form';
import { requireActive } from '@/lib/session';
import { readSignIns } from '@/lib/subs';
import { tx } from '@/lib/tx';

const HERE = '/app/it/subscriptions', at = (id: string | null) => (id ? `${HERE}?id=${id}` : HERE), again = () => { revalidatePath(HERE); revalidatePath('/app/alerts'); };

export async function saveSub(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id');
  const { data, error } = await supabase.rpc('it_sub_save', { p: { id, name: str(f, 'name'), supplier: str(f, 'supplier'), use_for: str(f, 'use_for'), per: str(f, 'per'), seats: between(f, 'seats', tx('The number of seats'), 1, 100000), price: moneyIn(f, 'price'), every: str(f, 'every'), currency: str(f, 'currency'),
    owner_id: str(f, 'owner_id'), renews_on: str(f, 'renews_on'), months: between(f, 'months', tx('The term in months'), 1, 60), notice_days: between(f, 'notice_days', tx('The days of notice'), 0, 365), self_renews: bool(f, 'self_renews'), note: str(f, 'note') } });
  if (error) fail(error);
  await audit(supabase, user, 'subscription_save', data as string);
  again();
  ok(tx('Saved'), at(data as string));
}
export async function decideSub(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, what = str(f, 'what');
  const { error } = await supabase.rpc('it_sub_decide', { p_sub: id, p_what: what, p_seats: what === 'fewer' ? between(f, 'seats', tx('The number of seats'), 1, 100000) : null, p_why: str(f, 'why') });
  if (error) fail(error);
  await audit(supabase, user, 'subscription_decide', id, { what });
  again();
  ok(what ? tx('The decision is written down.') : tx('The decision is taken back.'), at(id));
}
export async function giveSeats(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id')!, people = f.getAll('person').map(String).filter(Boolean), { data, error } = await supabase.rpc('it_sub_give', { p_sub: id, p_people: people });
  if (error) fail(error);
  again();
  ok(Number(data) === 1 ? tx('One seat is given.') : tx('{n} seats are given.', { n: Number(data) }), at(id));
}
/** The ticked seats, or with `leavers` every seat of people who have left the company. */
export async function takeSeats(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), leavers = str(f, 'leavers') === '1', seats = f.getAll('seat').map(String).filter(Boolean);
  if (!leavers && !seats.length) fail(tx('Tick at least one person.'));
  const { data, error } = await supabase.rpc('it_sub_take', { p_sub: id, p_seats: leavers ? null : seats });
  if (error) fail(error);
  await audit(supabase, user, 'subscription_seats_back', id ?? 'all', { n: data });
  again();
  ok(Number(data) === 1 ? tx('One seat is free again. Switch the account off at the supplier too.') : tx('{n} seats are free again. Switch the accounts off at the supplier too.', { n: Number(data) }), at(id));
}
/** The list of sign-ins of the supplier, pasted as it is. */
export async function readUse(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id')!, { rows, unread } = readSignIns(str(f, 'list') ?? '');
  if (!rows.length) fail(tx('No line could be read. One person per line: e-mail or name, then the day of the last sign-in.'));
  const { data, error } = await supabase.rpc('it_sub_used', { p_sub: id, p_day: str(f, 'day'), p_rows: rows });
  if (error) fail(error);
  const r = data as { found: number; others: string[] }, names = (xs: string[]) => `${xs.slice(0, 5).join(', ')}${xs.length > 5 ? '…' : ''}`;
  again();
  ok([tx('{n} people of the list were found.', { n: r.found }), r.others.length ? tx('{n} in the list hold no seat here: {names}', { n: r.others.length, names: names(r.others) }) : null, unread.length ? tx('{n} lines could not be read.', { n: unread.length }) : null].filter(Boolean).join(' '), at(id));
}
