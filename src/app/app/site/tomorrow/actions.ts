'use server';
import { revalidatePath } from 'next/cache';
import { recall } from '@/lib/recall';
import { requireActive } from '@/lib/session';
import { loadFacts, loadPlan, planBefore } from '@/lib/day-plan-server';
import { addDays } from '@/lib/claims';
import type { PlanRow } from '@/lib/day-plan';
import { fail, ok } from '@/lib/fail';
import { str } from '@/lib/form';
import { fmtDay } from '@/lib/format';
import { tx } from '@/lib/tx';

const rowsOf = (raw: string | null): PlanRow[] => { try { const v = JSON.parse(raw ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

/** Saves the whole day at once; `send` = it was shared with the crews as well. */
export async function saveDayPlan(f: FormData) {
  const { supabase } = await requireActive(), project = str(f, 'project'), day = str(f, 'day'), rows = rowsOf(str(f, 'rows')), send = str(f, 'send') === '1';
  if (!project || !day) fail(tx('Choose the project.'));
  const late = rows.find((r) => r.from && r.to && r.to <= r.from), odd = rows.find((r) => !Number.isInteger(r.people) || r.people < 0 || r.people > 2000);
  if (late) fail(tx('{c}: the end lies before the start', { c: late.crew || '—' }));
  if (odd) fail(tx('{c}: the number of people must lie between 0 and 2,000', { c: odd.crew || '—' }));
  if (!rows.some((r) => r.crew.trim())) fail(tx('The plan has no row yet.'));
  await recall(() => loadFacts(supabase, project!, day!), () => loadPlan(supabase, project!, day!), () => planBefore(supabase, project!, day!, addDays(day!, -7)));
  const { error } = await supabase.rpc('st_day_plan_save', { p_project: project, p_day: day, p_note: str(f, 'note'), p_lines: rows });
  if (error) fail(error.message);
  if (send) { const r = await supabase.rpc('st_day_plan_send', { p_project: project, p_day: day }); if (r.error) fail(r.error.message); }
  revalidatePath('/app/site/tomorrow', 'layout');
  ok(send ? tx('The plan of {d} is saved and marked as shared with the crews.', { d: fmtDay(day) }) : tx('The plan of {d} is saved.', { d: fmtDay(day) }), `/app/site/tomorrow?p=${project}&d=${day}`);
}
