'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str } from '@/lib/form';
import { fail } from '@/lib/fail';

const why = (m: string) => (/row-level security/.test(m) ? 'Bunun için yetkiniz yok.' : /duplicate/.test(m) ? 'Bu etiket zaten kayıtlı.' : m);
function done(r: { error: { message: string } | null; data?: unknown[] | null }) {
  if (r.error) fail(why(r.error.message));
  if (Array.isArray(r.data) && !r.data.length) fail('Bunun için yetkiniz yok.');
  revalidatePath('/app/bt');
}

export async function openTicket(f: FormData) {
  const { supabase } = await requireActive();
  const title = str(f, 'title');
  if (!title) fail('Sorunu bir cümleyle yazın.');
  done(await supabase.from('it_tickets').insert({ title, description: str(f, 'description'), priority: str(f, 'priority') }));
}
export async function handleTicket(f: FormData) {
  const { supabase } = await requireActive();
  const status = str(f, 'status')!;
  done(await supabase.from('it_tickets').update({ status, answer: str(f, 'answer'), closed_at: status === 'done' || status === 'cancelled' ? new Date().toISOString() : null }).eq('id', str(f, 'id')!).select('id'));
}
export async function saveAsset(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const row = { tag: str(f, 'tag'), kind: str(f, 'kind'), model: str(f, 'model'), serial_no: str(f, 'serial_no'), holder: str(f, 'holder'), status: str(f, 'status'), warranty_end: str(f, 'warranty_end') };
  if (!row.tag) fail('Etiket gerekli.');
  done(id ? await supabase.from('it_assets').update(row).eq('id', id).select('id') : await supabase.from('it_assets').insert(row));
}
