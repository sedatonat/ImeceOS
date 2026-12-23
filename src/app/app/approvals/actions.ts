'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { humanError } from '@/lib/fail';

export async function remind(kind: string, id: string): Promise<{ told?: number; error?: string }> {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.rpc('approval_remind', { p_kind: String(kind), p_id: String(id) });
  if (error) return { error: humanError(error) };
  revalidatePath('/app/approvals');
  return { told: Number(data ?? 0) };
}
