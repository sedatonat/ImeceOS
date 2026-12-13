'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, bool } from '@/lib/form';
import { coLabel } from '@/lib/coord';

const touch = (id: string) => { revalidatePath('/app/expediting/coordination'); revalidatePath(`/app/expediting/coordination/${id}`); };

/** Referans numarasından MR / RFQ / PO bağlantısını bul (mükerrer kart açılmasın). */
async function resolveRef(supabase: any, ref: string | null) {
  if (!ref) return {};
  const [mr, rfq, po] = await Promise.all([supabase.from('mr').select('id').eq('number', ref).maybeSingle(), supabase.from('rfq_r').select('id').eq('number', ref).maybeSingle(), supabase.from('po').select('id').eq('number', ref).maybeSingle()]);
  return { mr_id: mr.data?.id ?? null, rfq_id: rfq.data?.id ?? null, po_id: po.data?.id ?? null };
}

export async function createCoord(f: FormData) {
  const { supabase } = await requireActive();
  const title = str(f, 'title'); if (!title) fail('Başlık zorunlu.');
  const due = str(f, 'initial_due'); if (!due) fail('Termin zorunlu (kart terminsiz açılmaz).');
  const ref = str(f, 'ref_no');
  if (ref) { const { data: dup } = await supabase.from('coord_items').select('id, number').eq('ref_no', ref).neq('status', 'done').limit(1).maybeSingle(); if (dup && !bool(f, 'force')) fail(`Bu referansla açık kart var: ${dup.number}. Yine de açmak için "mükerrer değil" kutusunu işaretleyin.`); }
  const y = new Date().getFullYear();
  const { count } = await supabase.from('coord_items').select('id', { count: 'exact', head: true }).like('number', `KRD-${y}-%`);
  const row = { number: `KRD-${y}-${String((count ?? 0) + 1).padStart(4, '0')}`, title, description: str(f, 'description'), ref_no: ref, project_id: str(f, 'project_id'), assignee: str(f, 'assignee'), priority: str(f, 'priority') ?? 'normal', urgent: bool(f, 'urgent'), initial_due: due, ...(await resolveRef(supabase, ref)) };
  const { data, error } = await supabase.from('coord_items').insert(row).select('id').single();
  if (error) fail(error.message);
  redirect(`/app/expediting/coordination/${data!.id}`);
}

export async function addCoordNote(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, body = str(f, 'body'); if (!body) fail('Not boş olamaz.');
  await supabase.from('coord_notes').insert({ item_id: id, body, kind: 'note' });
  await supabase.from('coord_items').update({ last_update_at: new Date().toISOString() }).eq('id', id);
  touch(id);
}

export async function nudgeCoord(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { data: c } = await supabase.from('coord_items').select('nudges').eq('id', id).single();
  await supabase.from('coord_items').update({ nudges: (c?.nudges ?? 0) + 1 }).eq('id', id); // güncelleme sayılmaz: last_update_at değişmez
  await supabase.from('coord_notes').insert({ item_id: id, kind: 'nudge', body: 'Durum güncellemesi istendi.' });
  touch(id);
}

export async function setCoordStatus(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, st = str(f, 'status')!, note = str(f, 'note'), wait = str(f, 'waiting_on');
  if (st === 'waiting' && !wait) fail('"Cevap bekleniyor" için kimden beklendiği seçilmeli.');
  if (st === 'hold' && !note) fail('"Beklemede" için gerekçe zorunlu (kimin kararı, neye bağlı).');
  if (st === 'done' && !note) fail('Kapanış notu zorunlu: nihai durum ne oldu (sipariş verildi / iptal / başka karta taşındı)?');
  const patch: any = { status: st, last_update_at: new Date().toISOString(), waiting_on: st === 'waiting' ? wait : null, hold_reason: st === 'hold' ? note : null, closed_at: st === 'done' ? new Date().toISOString() : null };
  const { error } = await supabase.from('coord_items').update(patch).eq('id', id);
  if (error) fail(error.message);
  await supabase.from('coord_notes').insert({ item_id: id, kind: 'status', body: `Durum → ${coLabel(st)}${wait && st === 'waiting' ? ` (${wait})` : ''}${note ? ` — ${note}` : ''}` });
  touch(id);
}

/** İlk termini yalnız kartı açan değiştirir; revize termini sorumlu da değiştirebilir. Her değişiklik gerekçeli iz bırakır. */
export async function setCoordDue(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const id = str(f, 'id')!, which = str(f, 'which') === 'initial' ? 'initial_due' : 'revised_due', v = str(f, 'value'), why = str(f, 'why');
  if (!why) fail('Termin değişikliğinde gerekçe zorunlu.');
  const { data: c } = await supabase.from('coord_items').select('originator, assignee, initial_due, revised_due').eq('id', id).single();
  if (which === 'initial_due' && c?.originator !== user.id && profile.role !== 'admin') fail('İlk termini yalnız kartı açan (veya admin) değiştirebilir. Revize termin girin.');
  if (which === 'revised_due' && ![c?.originator, c?.assignee].includes(user.id) && profile.role === 'user') fail('Revize termini kartın sorumlusu veya açanı girebilir.');
  await supabase.from('coord_items').update({ [which]: v, last_update_at: new Date().toISOString() }).eq('id', id);
  await supabase.from('coord_notes').insert({ item_id: id, kind: 'due', body: `${which === 'initial_due' ? 'İlk termin' : 'Revize termin'}: ${(c as any)?.[which] ?? '—'} → ${v ?? '—'} — ${why}` });
  touch(id);
}

export async function editCoord(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!; const ref = str(f, 'ref_no');
  const patch: any = { title: str(f, 'title'), description: str(f, 'description'), ref_no: ref, assignee: str(f, 'assignee'), priority: str(f, 'priority') ?? 'normal', urgent: bool(f, 'urgent'), project_id: str(f, 'project_id'), ...(await resolveRef(supabase, ref)) };
  if (!patch.title) fail('Başlık zorunlu.');
  const { data: old } = await supabase.from('coord_items').select('assignee').eq('id', id).single();
  await supabase.from('coord_items').update({ ...patch, last_update_at: new Date().toISOString() }).eq('id', id);
  if (old?.assignee !== patch.assignee) await supabase.from('coord_notes').insert({ item_id: id, kind: 'status', body: 'Sorumlu değişti.' });
  touch(id);
}

export async function tagMeeting(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, d = str(f, 'date') ?? new Date().toISOString().slice(0, 10);
  const { data: c } = await supabase.from('coord_items').select('meetings').eq('id', id).single();
  const m = Array.from(new Set([...(c?.meetings ?? []), d])).sort();
  await supabase.from('coord_items').update({ meetings: m }).eq('id', id);
  touch(id);
}
