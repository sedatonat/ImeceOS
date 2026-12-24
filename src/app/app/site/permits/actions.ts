'use server';
import { tx } from '@/lib/tx';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { todayIst } from '@/lib/day';

// Rules are in the database (0056): no permit without an approved JSA, closer / time are written automatically,
// the author of a JSA cannot approve it, an approved JSA does not change. Here only a clear message is given.
const msg = (e: any) => (/row-level security/.test(e?.message ?? '') ? tx('You do not have permission for this action.') : e?.code === '23505' ? tx('This number / code is already registered.') : e?.message ?? tx('The operation could not be completed.'));
const nextNo = async (supabase: any, table: string, prefix: string) => {
  const y = Number(todayIst().slice(0, 4));
  const { count } = await supabase.from(table).select('id', { count: 'exact', head: true }).like('number', `${prefix}-${y}-%`);
  return `${prefix}-${y}-${String((count ?? 0) + 1).padStart(4, '0')}`;
};
/** datetime-local (local time, Turkey) → ISO. */
const dt = (v: string | null) => (v ? (/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : `${v}:00+03:00`) : null);

export async function savePermit(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, '_id');
  const row: Record<string, any> = {
    project_id: str(f, 'project_id'), permit_type: str(f, 'permit_type'), location: str(f, 'location'), description: str(f, 'description'),
    valid_from: dt(str(f, 'valid_from')), valid_to: dt(str(f, 'valid_to')), issuer: str(f, 'issuer'), receiver: str(f, 'receiver'),
    risk_assessment_id: str(f, 'risk_assessment_id'),
  };
  if (!row.project_id || !row.permit_type) fail(tx('Project and permit type are required.'));
  if (row.valid_from && row.valid_to && row.valid_to <= row.valid_from) fail(tx('The end must be after the start.'));
  if (!id) row.number = str(f, 'number') ?? (await nextNo(supabase, 'work_permits', 'PTW'));
  const { data, error } = id ? await supabase.from('work_permits').update(row).eq('id', id).select('id').single() : await supabase.from('work_permits').insert({ ...row, status: 'draft' }).select('id').single();
  if (error) fail(msg(error));
  revalidatePath('/app/site/permits');
  redirect(`/app/site/permits?id=${data!.id}`);
}

export async function setPermitStatus(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, '_id')!, to = str(f, 'to')!;
  const patch: Record<string, any> = { status: to };
  if (to === 'closed') patch.close_note = str(f, 'close_note');
  const { error } = await supabase.from('work_permits').update(patch).eq('id', id);
  if (error) fail(msg(error));
  revalidatePath('/app/site/permits');
  redirect(`/app/site/permits?id=${id}`);
}

// ───────────── Risk analizi (JSA) ─────────────
export async function saveRa(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, '_id');
  const row: Record<string, any> = { project_id: str(f, 'project_id'), title: str(f, 'title'), activity: str(f, 'activity'), location: str(f, 'location'), valid_until: str(f, 'valid_until') };
  if (!row.project_id || !row.title) fail(tx('Project and title are required.'));
  if (!id) { row.number = await nextNo(supabase, 'hse_risk_assessments', 'JSA'); row.prepared_by = user.id; }
  const { data, error } = id ? await supabase.from('hse_risk_assessments').update(row).eq('id', id).select('id').single() : await supabase.from('hse_risk_assessments').insert(row).select('id').single();
  if (error) fail(msg(error));
  revalidatePath('/app/site/permits/risk');
  redirect(`/app/site/permits/risk?id=${data!.id}`);
}

export async function saveRaItem(f: FormData) {
  const { supabase } = await requireActive();
  const ra = str(f, 'assessment_id')!, id = str(f, '_id');
  if (f.get('_delete')) {
    const { error } = await supabase.from('hse_risk_items').delete().eq('id', id!);
    if (error) fail(msg(error));
  } else {
    const n = (k: string) => { const v = num(f, k); return v === null ? null : Math.round(Number(v)); };
    const row = { assessment_id: ra, hazard: str(f, 'hazard'), consequence: str(f, 'consequence'), likelihood: n('likelihood'), severity: n('severity'), controls: str(f, 'controls'), residual_likelihood: n('residual_likelihood'), residual_severity: n('residual_severity') };
    if (!row.hazard || !row.controls) fail(tx('Hazard and control are required.'));
    if (!row.likelihood || !row.severity) fail(tx('Likelihood and severity must be chosen between 1 and 5.'));
    const { error } = id ? await supabase.from('hse_risk_items').update(row).eq('id', id) : await supabase.from('hse_risk_items').insert(row);
    if (error) fail(msg(error));
  }
  revalidatePath('/app/site/permits/risk');
  redirect(`/app/site/permits/risk?id=${ra}`);
}

export async function decideRa(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, '_id')!, to = str(f, 'to')!;
  const patch: Record<string, any> = { status: to };
  if (to === 'approved' || to === 'rejected') patch.decision_note = str(f, 'decision_note');
  const { error } = await supabase.from('hse_risk_assessments').update(patch).eq('id', id);
  if (error) fail(msg(error));
  revalidatePath('/app/site/permits/risk');
  redirect(`/app/site/permits/risk?id=${id}`);
}

export async function deleteRa(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('hse_risk_assessments').delete().eq('id', str(f, '_id')!);
  if (error) fail(error.code === '23503' ? tx('There is a permit linked to this risk assessment; it cannot be deleted.') : msg(error));
  revalidatePath('/app/site/permits/risk');
  redirect('/app/site/permits/risk');
}
