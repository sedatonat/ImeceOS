'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { num, str } from '@/lib/form';
import { recall } from '@/lib/recall';
import { tx } from '@/lib/tx';

const AT = '/app/site/man-days', back = (f: FormData) => { const b = str(f, 'back'); return b?.startsWith(AT) ? b : AT; };

/** The gate book of one day: one figure per firm, an empty box takes the figure back. */
export async function saveGate(f: FormData) {
  const { supabase } = await requireActive(), project = str(f, 'project'), day = str(f, 'day'), rows: { vendor: string | null; people: number | null }[] = [];
  if (!project || !day) fail(tx('Choose the site and the day.'));
  for (const key of f.getAll('firm').map(String)) {
    const n = num(f, `n_${key}`);
    if (n !== null && (n < 0 || n > 20000 || !Number.isInteger(n))) fail(tx('The number of people is a whole number.'));
    rows.push({ vendor: key === 'own' ? null : key, people: n });
  }
  const { error } = await supabase.rpc('st_gate_save', { p_project: project, p_day: day, p_rows: rows });
  if (error) fail(error.message);
  revalidatePath(AT); ok(tx('The gate book of the day is saved.'), back(f));
}
/** What the firm asks for in a month, and what we settled on. */
export async function saveClaim(f: FormData) {
  const { supabase } = await requireActive(), project = str(f, 'project'), vendor = str(f, 'vendor'), month = str(f, 'month'), man_days = num(f, 'man_days'), agreed = num(f, 'agreed');
  if ((man_days ?? 0) < 0 || (agreed ?? 0) < 0) fail(tx('Man-days cannot be negative.'));
  if (man_days === null && agreed !== null) fail(tx('Enter the figure of the firm first.'));
  await recall(() => supabase.from('st_man_claims').select('ref, why').eq('project_id', project!).eq('vendor_id', vendor!).eq('month', month!).maybeSingle());
  const { error } = await supabase.rpc('st_claim_save', { p: { project, vendor, month, man_days, agreed, ref: str(f, 'ref'), why: str(f, 'why') } });
  if (error) fail(error.message);
  revalidatePath(AT); ok(agreed === null ? tx('Saved.') : tx('The month is settled with this firm.'), back(f));
}
