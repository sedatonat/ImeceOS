'use server';
import { tx } from '@/lib/tx';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';

const KINDS = ['TELEMATICS', 'GPS_TRACKER', 'PHONE', 'AIRTAG'];

export async function addTracker(fd: FormData) {
  const { supabase } = await requireActive();
  const kind = String(fd.get('kind') ?? ''), label = String(fd.get('label') ?? '').trim(), trip = String(fd.get('trip') ?? '') || null;
  if (!KINDS.includes(kind) || !label) redirect('/app/tracking/devices?err=' + encodeURIComponent(tx('Device type and name are required')));
  let vehicle: string | null = null;
  if (trip) { const { data } = await supabase.from('lg_trip').select('vehicle_id').eq('code', trip).maybeSingle(); vehicle = data?.vehicle_id ?? null; }
  const { count } = await supabase.from('lg_tracker').select('code', { count: 'exact', head: true });
  const code = `TRK-${String((count ?? 0) + 1).padStart(4, '0')}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const { error } = await supabase.from('lg_tracker').insert({ code, kind, label, serial: String(fd.get('serial') ?? '').trim() || null, provider: String(fd.get('provider') ?? '').trim() || null,
    trip_code: trip, vehicle_id: vehicle, cargo_ref: String(fd.get('cargo') ?? '').trim() || null, poll_minutes: Math.max(1, Math.min(1440, +(fd.get('poll') ?? 15) || 15)), note: String(fd.get('note') ?? '').trim() || null });
  if (error) redirect('/app/tracking/devices?err=' + encodeURIComponent(error.message));
  revalidatePath('/app/tracking/devices');
  redirect('/app/tracking/devices?ok=' + code);
}

export async function toggleTracker(code: string, active: boolean) {
  const { supabase } = await requireActive();
  await supabase.from('lg_tracker').update({ active }).eq('code', code);
  revalidatePath('/app/tracking/devices');
}
