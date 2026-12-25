'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { moneyIn, num, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { tx } from '@/lib/tx';

/** A row rule that lets nothing through returns no row and no error: say so. */
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };
const refresh = () => { revalidatePath('/app/payroll/min-labour'); revalidatePath('/app/payroll/firms'); };
const back = (f: FormData, d: string) => { const b = str(f, 'back'); return b?.startsWith('/app/payroll/') ? b : d; };

/** One month of one firm on one site; without a firm it is our own line. */
export async function saveDeclaration(f: FormData) {
  const { supabase, user } = await requireActive(), project = str(f, 'project_id'), vendor = str(f, 'vendor_id'), period = str(f, 'period'), people = num(f, 'people'), days = num(f, 'days'), base = moneyIn(f, 'base');
  if (!project || !period || !/^\d{4}-\d{2}$/.test(period)) fail(tx('Choose the site and the month.'));
  if (people === null || days === null || base === null) fail(tx('Enter the people, the days and the earnings of the declaration.'));
  const row = { project_id: project, vendor_id: vendor, period, people: Math.round(people!), days: Math.round(days!), base, premium: moneyIn(f, 'premium'), paid_on: str(f, 'paid_on'), note: str(f, 'note') };
  const id = str(f, 'id');
  must(id ? await supabase.from('pr_declarations').update(row).eq('id', id).select('id') : await supabase.from('pr_declarations').insert(row).select('id'));
  await audit(supabase, user, id ? 'pr_declaration_change' : 'pr_declaration_new', project!, { period, vendor });
  refresh();
  ok(tx('The declaration is saved.'), back(f, '/app/payroll/firms'));
}
export async function dropDeclaration(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  must(await supabase.from('pr_declarations').delete().eq('id', id).select('id'));
  await audit(supabase, user, 'pr_declaration_delete', id, {});
  refresh();
  ok(tx('The declaration is deleted.'), back(f, '/app/payroll/firms'));
}
/** The premiums of a month are paid: every open line of the month, or one line. */
export async function payDeclaration(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), day = str(f, 'paid_on');
  if (!day) fail(tx('Enter the day of the payment.'));
  must(await supabase.from('pr_declarations').update({ paid_on: day }).eq('id', id!).select('id'));
  await audit(supabase, user, 'pr_declaration_paid', id!, { day });
  refresh();
  ok(tx('The payment is noted.'), back(f, '/app/payroll/firms'));
}
/** Our own line of a month for every site in Türkiye, out of payroll. */
export async function takeFromPayroll(f: FormData) {
  const { supabase, user } = await requireActive(), period = str(f, 'period')!;
  const { data, error } = await supabase.rpc('pr_take_own', { p_period: period });
  if (error) fail(error.message);
  await audit(supabase, user, 'pr_take_own', period, { sites: data });
  refresh();
  ok(Number(data) ? tx('Taken from payroll for {n} sites.', { n: Number(data) }) : tx('Nobody in this payroll has a site in Türkiye on the personnel card.'), back(f, '/app/payroll/min-labour'));
}
export async function saveSite(f: FormData) {
  const { supabase, user } = await requireActive(), project = str(f, 'project_id')!, kind = str(f, 'kind') === 'building' ? 'building' : 'contract', ratio = num(f, 'ratio');
  if (!ratio || ratio <= 0 || ratio > 100) fail(tx('Enter the labour ratio in percent.'));
  if (kind === 'building' && (!num(f, 'area_m2') || !str(f, 'class'))) fail(tx('Enter the area and the class of the building as they stand in the building permit.'));
  must(await supabase.from('pr_sites').upsert({ project_id: project, kind, ratio, ratio_code: str(f, 'ratio_code'), area_m2: kind === 'building' ? num(f, 'area_m2') : null, class: kind === 'building' ? str(f, 'class') : null, file_no: str(f, 'file_no'), started_on: str(f, 'started_on'), finished_on: str(f, 'finished_on'), cleared_on: str(f, 'cleared_on'), note: str(f, 'note') }, { onConflict: 'project_id' }).select('project_id'));
  await audit(supabase, user, 'pr_site', project, { kind, ratio });
  refresh();
  ok(tx('Saved'), `/app/payroll/min-labour?id=${project}`);
}
/** The official lists: a changed ratio, or the unit costs of a year. An empty field leaves the value as it is. */
export async function saveLists(f: FormData) {
  const { supabase, user } = await requireActive(), year = Number(str(f, 'year')), costs: { year: number; class: string; amount: number }[] = [], ratios: Record<string, unknown>[] = [];
  for (const k of f.keys()) {
    const v = k.startsWith('cost:') ? moneyIn(f, k) : k.startsWith('ratio:') ? num(f, k) : null;
    if (!v) continue;
    if (k.startsWith('cost:')) costs.push({ year, class: k.slice(5), amount: v }); else ratios.push({ code: k.slice(6), ratio: v });
  }
  const own = num(f, 'new_ratio');
  if (str(f, 'new_name') && !own) fail(tx('Enter the labour ratio in percent.'));
  if (costs.length) must(await supabase.from('pr_unit_costs').upsert(costs, { onConflict: 'org_id,year,class' }).select('class'));
  for (const r of ratios) must(await supabase.from('pr_labour_ratios').update({ ratio: r.ratio }).eq('code', String(r.code)).select('code'));
  if (str(f, 'new_name')) must(await supabase.from('pr_labour_ratios').insert({ code: `own_${Date.now().toString(36)}`, name: str(f, 'new_name'), ratio: own, sort: 500 }).select('code'));
  await audit(supabase, user, 'pr_lists', String(year || ''), { costs: costs.length, ratios: ratios.length });
  refresh();
  ok(tx('Saved'), `/app/payroll/min-labour?lists=1${year ? `&y=${year}` : ''}`);
}
