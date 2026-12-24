'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { str } from '@/lib/form';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

/** Gives the chosen cards and routines to one person, or leaves only the newest copy of the chosen routines open. */
export async function handOut(f: FormData) {
  const { supabase, user } = await requireActive(), to = str(f, 'to'), back = str(f, 'back') ?? '/app/tasks/workload';
  const cards = f.getAll('card').map(String), rules = f.getAll('rule').map(String), only = str(f, 'do') === 'newest';
  if (!cards.length && !rules.length) fail(tx('Choose at least one row.'));
  if (!only && !to) fail(tx('Choose a person.'));
  const { data, error } = only ? await supabase.rpc('tm_clear_piles', { p_rules: rules }) : await supabase.rpc('tm_hand_out', { p_cards: cards, p_rules: rules, p_to: to });
  if (error) fail(error);
  const r = data as { cards?: number; closed?: number; rules?: number; kept: number };
  await audit(supabase, user, only ? 'tm_clear_piles' : 'tm_hand_out', to ?? '', r);
  revalidatePath('/app/tasks', 'layout');
  ok([
    only ? tx('{n} older copies are closed. From now on a new copy replaces the one before it.', { n: r.closed ?? 0 }) : tx('{n} cards have a new owner.', { n: r.cards ?? 0 }),
    r.rules ? tx('{n} routines too: their next copies open on the same person.', { n: r.rules }) : '',
    r.kept ? tx('{n} were left as they are, because you may not change them.', { n: r.kept }) : '',
  ].filter(Boolean).join(' '), back);
}
