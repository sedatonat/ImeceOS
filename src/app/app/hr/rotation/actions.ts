'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { between, str } from '@/lib/form';
import { fmtDay } from '@/lib/format';
import { tx } from '@/lib/tx';

const AT = '/app/hr/rotation', refresh = () => revalidatePath(AT, 'layout');
const said = (r: { error: { message: string } | null }) => { if (r.error) fail(r.error.message); };

export async function saveTrip(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id'), out = str(f, 'out'), back = str(f, 'back');
  said(await supabase.rpc('hr_trip_save', { p: { id, employee: str(f, 'employee'), out, back, ticket_out: str(f, 'ticket_out'), ticket_back: str(f, 'ticket_back'), cover: str(f, 'cover'), note: str(f, 'note') } }));
  refresh();
  ok(tx('The journey is saved: out on {a}, back on {b}.', { a: fmtDay(out), b: fmtDay(back) }));
}
export async function tripBack(f: FormData) {
  const { supabase } = await requireActive();
  said(await supabase.rpc('hr_trip_back', { p_id: str(f, 'id'), p_day: str(f, 'returned_on') }));
  refresh();
  ok(tx('Saved: back on site. The next turn is counted from this day.'));
}
export async function dropTrip(f: FormData) {
  const { supabase } = await requireActive();
  said(await supabase.rpc('hr_trip_drop', { p_id: str(f, 'id') }));
  refresh();
  ok(tx('The journey is called off.'));
}
/** The renewal at the office; with a new end date the paper goes on the card and the renewal is closed. */
export async function saveRenewal(f: FormData) {
  const { supabase } = await requireActive(), until = str(f, 'until');
  said(await supabase.rpc('hr_renewal_save', { p: { employee: str(f, 'employee'), paper: str(f, 'paper'), asked: str(f, 'asked'), expected: str(f, 'expected'), office: str(f, 'office'), ref: str(f, 'ref'), until } }));
  refresh(); revalidatePath('/app/hr', 'layout');
  ok(until ? tx('The new paper is on the card, valid until {d}.', { d: fmtDay(until) }) : tx('The application is saved.'));
}
export async function saveRotation(f: FormData) {
  const { supabase } = await requireActive(), project_id = str(f, 'project_id');
  const row = { project_id, weeks_on: between(f, 'weeks_on', tx('Weeks on site'), 1, 104), days_home: between(f, 'days_home', tx('Days at home'), 1, 120), who: str(f, 'who') === 'permit' ? 'permit' : 'all', ticket_days: between(f, 'ticket_days', tx('Days'), 0, 180) ?? 21, permit_days: between(f, 'permit_days', tx('Days'), 0, 365) ?? 60 };
  if (!project_id || !row.weeks_on || !row.days_home) fail(tx('Write the weeks on site and the days at home.'));
  const { data, error } = await supabase.from('hr_rotations').upsert(row).select('project_id');
  if (error) fail(error.message);
  if (!data?.length) fail(tx('You do not have permission for this action.'));
  refresh();
  ok(tx('The rule of the site is saved.'), `${AT}?rules=1`);
}
export async function dropRotation(f: FormData) {
  const { supabase } = await requireActive(), { data, error } = await supabase.from('hr_rotations').delete().eq('project_id', str(f, 'project_id')!).select('project_id');
  if (error) fail(error.message);
  if (!data?.length) fail(tx('You do not have permission for this action.'));
  refresh();
  ok(tx('The site has no rotation any more.'), `${AT}?rules=1`);
}
