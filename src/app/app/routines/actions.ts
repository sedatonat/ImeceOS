'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { periodOf } from '@/lib/routines';
import { tx } from '@/lib/tx';

export async function logRun(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'template_id')!, st = str(f, 'status')!, note = str(f, 'note');
  if (st === 'skipped' && !note) fail(tx('"Not done" requires a reason (e.g. document not received, staff on leave, system down).'));
  const { data: t } = await supabase.from('routine_templates').select('freq').eq('id', id).single();
  const day = str(f, 'day') ? new Date(str(f, 'day')!) : new Date();
  const period = periodOf(t!.freq, day);
  const checked = f.getAll('ci').map(String);
  const { data: tt } = await supabase.from('routine_templates').select('checklist, evidence_text').eq('id', id).single();
  const items = (tt?.checklist ?? '').split('\n').map((x: string) => x.replace(/^[-•·☐\s]+/, '').trim()).filter(Boolean);
  if (st === 'done' && items.length && checked.length < items.length) fail(tx('{n} checklist items are not ticked. Tick the missing item or choose "not done" and give a reason.', { n: items.length - checked.length }));
  if (st === 'done' && tt?.evidence_text && !str(f, 'evidence')) fail(tx('Evidence required: {what}', { what: tt.evidence_text }));
  const { error } = await supabase.from('routine_runs').upsert({ template_id: id, period, status: st, note, evidence: str(f, 'evidence'), checked_items: checked, done_at: new Date().toISOString(), verify_status: null, verify_note: null, verified_by: null, verified_at: null }, { onConflict: 'template_id,period' });
  if (error) fail(error.message);
  revalidatePath('/app/routines');
}
/** Checker: whoever did the task cannot verify their own record (segregation of duties). A returned record needs a reason. */
export async function verifyRun(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const id = str(f, 'id')!, v = str(f, 'v')!, note = str(f, 'verify_note');
  const { data: r } = await supabase.from('routine_runs').select('done_by').eq('id', id).single();
  if (r?.done_by === user.id && profile.role !== 'admin') fail(tx('You cannot check your own record; someone else must check it.'));
  if (v === 'returned' && !note) fail(tx('When sending back, write what is missing.'));
  const { error } = await supabase.from('routine_runs').update({ verify_status: v, verify_note: note, verified_by: user.id, verified_at: new Date().toISOString() }).eq('id', id);
  if (error) fail(error.message);
  revalidatePath('/app/routines');
}
export async function undoRun(f: FormData) {
  const { supabase } = await requireActive();
  await supabase.from('routine_runs').delete().eq('id', str(f, 'id')!);
  revalidatePath('/app/routines');
}
export async function saveTemplate(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  if (!str(f, 'title')) fail(tx('Title is required.'));
  const row = { title: str(f, 'title'), area: str(f, 'area') ?? 'genel', freq: str(f, 'freq') ?? 'daily', slot: str(f, 'slot'), weekday: num(f, 'weekday'), owner_id: str(f, 'owner_id'), owner_role: str(f, 'owner_role'),
    procedure: str(f, 'procedure'), control_text: str(f, 'control_text'), link: str(f, 'link'), auto_note: str(f, 'auto_note'), active: f.get('active') !== 'off', sort: num(f, 'sort') ?? 100,
    purpose: str(f, 'purpose'), evidence_text: str(f, 'evidence_text'), checklist: str(f, 'checklist'), complexity: str(f, 'complexity'), impact: str(f, 'impact'), minutes: num(f, 'minutes'),
    due_time: str(f, 'due_time'), weekdays: str(f, 'weekdays'), checker_role: str(f, 'checker_role'), needs_check: f.get('needs_check') !== 'off' };
  const { error } = id ? await supabase.from('routine_templates').update(row).eq('id', id) : await supabase.from('routine_templates').insert(row);
  if (error) fail(error.message);
  revalidatePath('/app/routines'); redirect('/app/routines/templates');
}
export async function saveDelegation(f: FormData) {
  const { supabase } = await requireActive();
  const from = str(f, 'from_user'), to = str(f, 'to_user'), s = str(f, 'start_date'), e = str(f, 'end_date');
  if (!from || !to || !s || !e) fail(tx('Delegator, delegate and dates are required.'));
  if (from === to) fail(tx('Delegator and delegate cannot be the same person.'));
  const { error } = await supabase.from('delegations').insert({ from_user: from, to_user: to, start_date: s, end_date: e, reason: str(f, 'reason') ?? 'izin', handover_note: str(f, 'handover_note') });
  if (error) fail(error.message);
  revalidatePath('/app/routines/handover');
}
export async function closeDelegation(f: FormData) {
  const { supabase } = await requireActive();
  await supabase.from('delegations').update({ status: str(f, 'status') ?? 'done' }).eq('id', str(f, 'id')!);
  revalidatePath('/app/routines/handover');
}
