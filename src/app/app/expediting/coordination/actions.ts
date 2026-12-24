'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, bool } from '@/lib/form';
import { coLabel } from '@/lib/coord';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

const touch = (id: string) => { revalidatePath('/app/expediting/coordination'); revalidatePath(`/app/expediting/coordination/${id}`); };

/** Find the MR / RFQ / PO link from the reference number (so a duplicate card is not opened). */
async function resolveRef(supabase: any, ref: string | null) {
  if (!ref) return {};
  const [mr, rfq, po] = await Promise.all([supabase.from('mr').select('id').eq('number', ref).maybeSingle(), supabase.from('rfq_r').select('id').eq('number', ref).maybeSingle(), supabase.from('po').select('id').eq('number', ref).maybeSingle()]);
  return { mr_id: mr.data?.id ?? null, rfq_id: rfq.data?.id ?? null, po_id: po.data?.id ?? null };
}

export async function createCoord(f: FormData) {
  const { supabase } = await requireActive();
  const title = str(f, 'title'); if (!title) fail(tx('Title is required.'));
  const due = str(f, 'initial_due'); if (!due) fail(tx('Due date is required (a card cannot be opened without one).'));
  const ref = str(f, 'ref_no');
  if (ref) { const { data: dup } = await supabase.from('coord_items').select('id, number').eq('ref_no', ref).neq('status', 'done').limit(1).maybeSingle(); if (dup && !bool(f, 'force')) fail(tx('There is an open card with this reference: {number}. To open it anyway, tick the "not a duplicate" box.', { number: dup.number })); }
  const y = Number(todayIst().slice(0, 4));
  const { count } = await supabase.from('coord_items').select('id', { count: 'exact', head: true }).like('number', `KRD-${y}-%`);
  const row = { number: `KRD-${y}-${String((count ?? 0) + 1).padStart(4, '0')}`, title, description: str(f, 'description'), ref_no: ref, project_id: str(f, 'project_id'), assignee: str(f, 'assignee'), priority: str(f, 'priority') ?? 'normal', urgent: bool(f, 'urgent'), initial_due: due, ...(await resolveRef(supabase, ref)) };
  const { data, error } = await supabase.from('coord_items').insert(row).select('id').single();
  if (error) fail(error.message);
  redirect(`/app/expediting/coordination/${data!.id}`);
}

export async function addCoordNote(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, body = str(f, 'body'); if (!body) fail(tx('The note cannot be empty.'));
  await supabase.from('coord_notes').insert({ item_id: id, body, kind: 'note' });
  await supabase.from('coord_items').update({ last_update_at: new Date().toISOString() }).eq('id', id);
  touch(id);
}

export async function nudgeCoord(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { data: c } = await supabase.from('coord_items').select('nudges').eq('id', id).single();
  await supabase.from('coord_items').update({ nudges: (c?.nudges ?? 0) + 1 }).eq('id', id); // does not count as an update: last_update_at stays
  await supabase.from('coord_notes').insert({ item_id: id, kind: 'nudge', body: tx('Status update requested.') });
  touch(id);
}

export async function setCoordStatus(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, st = str(f, 'status')!, note = str(f, 'note'), wait = str(f, 'waiting_on');
  if (st === 'waiting' && !wait) fail(tx('For "Awaiting reply" select who it is expected from.'));
  if (st === 'hold' && !note) fail(tx('"On hold" requires a reason (whose decision, what it depends on).'));
  if (st === 'done' && !note) fail(tx('A closing note is required: what was the final outcome (ordered / cancelled / moved to another card)?'));
  const patch: any = { status: st, last_update_at: new Date().toISOString(), waiting_on: st === 'waiting' ? wait : null, hold_reason: st === 'hold' ? note : null, closed_at: st === 'done' ? new Date().toISOString() : null };
  const { error } = await supabase.from('coord_items').update(patch).eq('id', id);
  if (error) fail(error.message);
  await supabase.from('coord_notes').insert({ item_id: id, kind: 'status', body: tx('Status → {a}{b}{c}', { a: coLabel(st), b: wait && st === 'waiting' ? ` (${wait})` : '', c: note ? ` — ${note}` : '' }) });
  touch(id);
}

/** Only the card's creator changes the first due date; the owner can also change the revised one. Every change leaves a trace with a reason. */
export async function setCoordDue(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const id = str(f, 'id')!, which = str(f, 'which') === 'initial' ? 'initial_due' : 'revised_due', v = str(f, 'value'), why = str(f, 'why');
  if (!why) fail(tx('A reason is required when changing the due date.'));
  const { data: c } = await supabase.from('coord_items').select('originator, assignee, initial_due, revised_due').eq('id', id).single();
  if (which === 'initial_due' && c?.originator !== user.id && profile.role !== 'admin') fail(tx('Only the card\'s creator (or admin) can change the first due date. Enter a revised date.'));
  if (which === 'revised_due' && ![c?.originator, c?.assignee].includes(user.id) && profile.role === 'user') fail(tx('The revised due date can be entered by the card\'s owner or creator.'));
  await supabase.from('coord_items').update({ [which]: v, last_update_at: new Date().toISOString() }).eq('id', id);
  await supabase.from('coord_notes').insert({ item_id: id, kind: 'due', body: `${which === 'initial_due' ? tx('First due date') : tx('Revised due date')}: ${(c as any)?.[which] ?? '—'} → ${v ?? '—'} — ${why}` });
  touch(id);
}

export async function editCoord(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!; const ref = str(f, 'ref_no');
  const patch: any = { title: str(f, 'title'), description: str(f, 'description'), ref_no: ref, assignee: str(f, 'assignee'), priority: str(f, 'priority') ?? 'normal', urgent: bool(f, 'urgent'), project_id: str(f, 'project_id'), ...(await resolveRef(supabase, ref)) };
  if (!patch.title) fail(tx('Title is required.'));
  const { data: old } = await supabase.from('coord_items').select('assignee').eq('id', id).single();
  await supabase.from('coord_items').update({ ...patch, last_update_at: new Date().toISOString() }).eq('id', id);
  if (old?.assignee !== patch.assignee) await supabase.from('coord_notes').insert({ item_id: id, kind: 'status', body: tx('Owner changed.') });
  touch(id);
}

export async function tagMeeting(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, d = str(f, 'date') ?? todayIst();
  const { data: c } = await supabase.from('coord_items').select('meetings').eq('id', id).single();
  const m = Array.from(new Set([...(c?.meetings ?? []), d])).sort();
  await supabase.from('coord_items').update({ meetings: m }).eq('id', id);
  touch(id);
}
