'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str } from '@/lib/form';

/** Writes the difference to the books as a draft voucher and opens it: the accountant looks at it and posts it. */
export async function bookSeverance(f: FormData) {
  const { supabase } = await requireActive(), { data, error } = await supabase.rpc('pr_burden_book', { p_day: str(f, 'day') });
  if (error) fail(error.message);
  revalidatePath('/app/payroll/severance');
  redirect(`/app/accounting/entries/${data}`);
}
