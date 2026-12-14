'use server';
import { tx } from '@/lib/tx';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str } from '@/lib/form';
import { fail } from '@/lib/fail';
import { MILESTONE_KIND_LABEL, MILESTONE_TEMPLATES, templateDate } from '@/lib/milestones';

const back = (f: FormData) => revalidatePath((str(f, 'doc_type') === 'mr' ? '/app/requisitions/' : '/app/orders/') + str(f, 'doc_id'));

/** Adds the steps of a standard template; planned dates count back from the PO delivery date. Kinds already on the document are skipped. */
export async function addMilestoneTemplate(f: FormData) {
  const { supabase } = await requireActive();
  const doc_type = str(f, 'doc_type')!, doc_id = str(f, 'doc_id')!;
  const tpl = MILESTONE_TEMPLATES[str(f, 'template') ?? ''];
  if (!tpl) fail(tx('Choose a template.'));
  const [{ data: have }, { data: po }] = await Promise.all([
    supabase.from('milestones').select('kind').eq('doc_type', doc_type).eq('doc_id', doc_id),
    doc_type === 'po' ? supabase.from('po').select('delivery_date').eq('id', doc_id).maybeSingle() : Promise.resolve({ data: null as any }),
  ]);
  const got = new Set((have ?? []).map((m: any) => m.kind).filter(Boolean));
  const rows = tpl.steps.filter((x) => !got.has(x.kind)).map((x) => ({ doc_type, doc_id, kind: x.kind, title: tx(MILESTONE_KIND_LABEL[x.kind]), planned_date: templateDate(po?.delivery_date, x.daysBefore), owner: str(f, 'owner') }));
  if (rows.length) { const { error } = await supabase.from('milestones').insert(rows); if (error) fail(error.message); }
  back(f);
}

/** Forecast date and owner change freely; the planned date changes too, but the baseline (original commitment) is kept by the database. */
export async function updateMilestone(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('milestones').update({ forecast_date: str(f, 'forecast_date'), owner: str(f, 'owner'), kind: str(f, 'kind') }).eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  back(f);
}
