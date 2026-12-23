'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { humanError } from '@/lib/fail';
import { requireActive } from '@/lib/session';

type Result = { error?: string };
/** Sets the unloading day agreed with the site. The database checks logistics.trips.change and leaves a note on the trip. */
export async function setSlot(trip: string, day: string | null): Promise<Result> {
  const { supabase, user } = await requireActive();
  const { error } = await supabase.rpc('lg_set_slot', { p_trip: trip, p_day: day });
  if (error) return { error: humanError(error) };
  await audit(supabase, user, 'trip_slot', trip, { day });
  revalidatePath('/app/logistics', 'layout');
  return {};
}
/** Marks one document of a trip as ready or missing, with the same check. */
export async function setDocument(trip: string, doc: string, has: boolean): Promise<Result> {
  const { supabase, user } = await requireActive();
  const { error } = await supabase.rpc('lg_set_document', { p_trip: trip, p_doc: doc, p_has: has });
  if (error) return { error: humanError(error) };
  await audit(supabase, user, 'trip_document', trip, { doc, has });
  revalidatePath('/app/logistics', 'layout');
  return {};
}
