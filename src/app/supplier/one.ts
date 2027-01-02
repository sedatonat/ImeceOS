import { notFound } from 'next/navigation';
import { humanError } from '@/lib/fail';
import type { OneRfq } from '@/lib/supplier';
import type { Visitor } from './data';

/** One RFQ with everything this firm may know about it (sp_rfq). */
export async function oneRfq(supabase: Visitor['supabase'], id: string, as?: string): Promise<OneRfq> {
  const { data, error } = await supabase.rpc('sp_rfq', { p_rfq: id, p_as: as ?? null });
  if (error && ['P0002', '22P02', '42501'].includes(error.code)) notFound();
  if (error) throw new Error(humanError(error));
  return data as OneRfq;
}
