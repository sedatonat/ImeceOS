'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { audit } from '@/lib/audit';
import { RULE_KINDS } from '@/lib/payment-docs';
import { tx } from '@/lib/tx';

/** Saves which documents are asked for before a payment, and from whom. */
export async function saveRules(f: FormData) {
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const { data: may } = await supabase.rpc('has_perm', { p_org: org, p_key: 'maliyet.payment_doc_rules.manage' });
  if (!may) fail(tx('You are not authorised for this action. If you need it, ask your administrator to add it to your role.'));
  const on = f.getAll('kind').map(String).filter((k) => RULE_KINDS.includes(k)), off = RULE_KINDS.filter((k) => !on.includes(k));
  const rows = on.map((kind) => ({ kind, applies_to: f.get(`a_${kind}`) === 'all' ? 'all' : 'subcontract' }));
  if (rows.length) { const { error } = await supabase.from('payment_doc_rules').upsert(rows, { onConflict: 'org_id,kind' }); if (error) fail(error.message); }
  if (off.length) { const { error } = await supabase.from('payment_doc_rules').delete().in('kind', off); if (error) fail(error.message); }
  await audit(supabase, user, 'payment_doc_rules', String(org), { rules: rows });
  revalidatePath('/app/vendors/documents');
  ok(tx('Saved'));
}
