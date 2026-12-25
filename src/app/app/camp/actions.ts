'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { bool, moneyIn, num, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { MEALS, monthOf } from '@/lib/camp';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';

const refresh = () => revalidatePath('/app/camp', 'layout');
/** A row rule that lets nothing through returns no row and no error: say so. */
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };
const back = (f: FormData, to: string) => { const v = str(f, 'back'); return v && /^\/app\/camp(\/|\?|$)/.test(v) ? v : to; };

// ── Beds ──
/** One person into one bed that was chosen on the plan. */
export async function giveBed(f: FormData) {
  const { supabase } = await requireActive();
  const employee = str(f, 'employee_id'), person = str(f, 'person'), here = bool(f, 'arrived'), from = str(f, 'from_on') ?? todayIst();
  if (!employee && !person) fail(tx('Enter the name of the person.'));
  must(await supabase.from('cp_stays').insert({ camp_id: str(f, 'camp_id'), room_id: str(f, 'room_id'), bed: num(f, 'bed'), employee_id: employee, vendor_id: employee ? null : str(f, 'vendor_id'), person: person ?? '—', from_on: from, until_on: str(f, 'until_on'), arrived_on: here ? from : null }).select('id'));
  refresh();
  ok(tx('The bed is given.'), back(f, '/app/camp'));
}
/** Several people at once; the database chooses the beds. */
export async function placePeople(f: FormData) {
  const { supabase, user } = await requireActive();
  const camp = str(f, 'camp_id'), vendor = str(f, 'vendor_id'), picked = f.getAll('employee').map((id) => ({ employee: String(id) })), names = (str(f, 'names') ?? '').split('\n').map((n) => n.trim()).filter(Boolean).map((name) => ({ name }));
  const people = vendor ? names : picked;
  if (!people.length) fail(vendor ? tx('Write the names, one per line.') : tx('Tick at least one person.'));
  const { data, error } = await supabase.rpc('cp_place', { p_camp: camp, p_people: people, p_vendor: vendor, p_from: str(f, 'from_on') ?? todayIst(), p_arrived: bool(f, 'arrived'), p_kind: str(f, 'kind') ?? 'worker', p_block: str(f, 'block') });
  if (error) fail(error.message);
  const rooms = [...new Set(((data ?? []) as { room: string }[]).map((r) => r.room))];
  await audit(supabase, user, 'camp_place', camp!, { n: people.length, rooms });
  refresh();
  ok(tx('{n} people have a bed: {r}', { n: people.length, r: rooms.slice(0, 12).join(', ') + (rooms.length > 12 ? ' …' : '') }), `/app/camp?c=${camp}`);
}
export async function changeStay(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, what = str(f, 'what'), on = str(f, 'on') ?? todayIst();
  if (what === 'cancel') must(await supabase.from('cp_stays').delete().eq('id', id).is('arrived_on', null).select('id'));
  else if (what === 'move') {
    const [room, bed] = (str(f, 'to') ?? '').split(':');
    if (!room || !bed) fail(tx('Choose the new bed.'));
    must(await supabase.from('cp_stays').update({ room_id: room, bed: Number(bed) }).eq('id', id).select('id'));
  } else must(await supabase.from('cp_stays').update(what === 'arrive' ? { arrived_on: on } : what === 'until' ? { until_on: str(f, 'on') } : { left_on: on }).eq('id', id).select('id'));
  refresh();
  ok(what === 'arrive' ? tx('Marked as arrived.') : what === 'until' ? tx('Saved') : what === 'move' ? tx('Moved to the new bed.') : what === 'cancel' ? tx('The booking is deleted, the bed is free.') : tx('The bed is free.'), back(f, '/app/camp'));
}
export async function clearBeds(f: FormData) {
  const { supabase, user } = await requireActive();
  const ids = f.getAll('id').map(String);
  if (!ids.length) fail(tx('Tick at least one person.'));
  const { data, error } = await supabase.rpc('cp_clear', { p_ids: ids });
  if (error) fail(error.message);
  await audit(supabase, user, 'camp_clear', 'beds', { n: Number(data) });
  refresh();
  ok(tx('{n} beds are free again.', { n: Number(data) }), back(f, '/app/camp'));
}

// ── Meals ──
export async function saveMeals(f: FormData) {
  const { supabase } = await requireActive();
  const camp = str(f, 'camp_id'), day = str(f, 'day'), what = str(f, 'what') === 'eaten' ? 'eaten' : 'ordered';
  const rows = f.getAll('vendor').map(String).flatMap((v) => MEALS.map((meal) => ({ vendor: v || null, meal, n: num(f, `n_${v}_${meal}`) }))).filter((r) => r.n !== null);
  if (!rows.length) fail(tx('Enter at least one number.'));
  if (rows.some((r) => r.n! < 0 || !Number.isInteger(r.n))) fail(tx('Whole numbers only.'));
  const { data, error } = await supabase.rpc('cp_save_meals', { p_camp: camp, p_day: day, p_what: what, p_rows: rows });
  if (error) fail(error.message);
  if (!Number(data)) fail(tx('You do not have permission for this action.'));
  refresh();
  ok(what === 'ordered' ? tx('The order is saved.') : tx('The numbers are saved.'), back(f, '/app/camp/meals'));
}
export async function saveBill(f: FormData) {
  const { supabase, user } = await requireActive();
  const camp = str(f, 'camp_id'), month = monthOf(str(f, 'month')!);
  must(await supabase.from('cp_bills').upsert({ camp_id: camp, month, invoice_no: str(f, 'invoice_no'), note: str(f, 'note'), ...Object.fromEntries(MEALS.map((m) => [m, num(f, m)])) }, { onConflict: 'camp_id,month' }).select('month'));
  await audit(supabase, user, 'camp_bill', `${camp}:${month}`);
  refresh();
  ok(tx('Saved'), back(f, '/app/camp/meals'));
}

// ── Shuttles ──
export async function saveRoute(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id'), price = moneyIn(f, 'day_price'), row = { project_id: str(f, 'project_id'), name: str(f, 'name'), from_place: str(f, 'from_place'), to_place: str(f, 'to_place'), leaves_at: str(f, 'leaves_at'), back_at: str(f, 'back_at'), seats: num(f, 'seats'), plate: str(f, 'plate'), vendor_id: str(f, 'vendor_id'), is_active: !bool(f, 'stopped') };
  if (!row.project_id || !row.name || !row.from_place || !row.to_place || !row.leaves_at || !row.seats) fail(tx('A route needs a project, a name, both ends, the time and the number of seats.'));
  const r = id ? await supabase.from('cp_routes').update(row).eq('id', id).select('id') : await supabase.from('cp_routes').insert(row).select('id');
  must(r);
  const route = (r.data as { id: string }[])[0].id;
  if (f.has('day_price')) {
    const c = price === null ? await supabase.from('cp_route_costs').delete().eq('route_id', route) : await supabase.from('cp_route_costs').upsert({ route_id: route, day_price: price, currency: str(f, 'currency') ?? 'TRY' }, { onConflict: 'route_id' });
    if (c.error) fail(c.error.message);
  }
  await audit(supabase, user, id ? 'shuttle_change' : 'shuttle_create', route);
  refresh();
  ok(tx('Saved'), '/app/camp/shuttles');
}
export async function saveRides(f: FormData) {
  const { supabase } = await requireActive();
  const day = str(f, 'day') ?? todayIst(), rows = f.getAll('route').map(String).flatMap((id) => { const n = num(f, `n_${id}`); return n === null ? [] : [{ route_id: id, day, riders: n }]; });
  if (!rows.length) fail(tx('Enter at least one number.'));
  if (day > todayIst()) fail(tx('The day cannot be in the future.'));
  must(await supabase.from('cp_rides').upsert(rows, { onConflict: 'route_id,day' }).select('route_id'));
  refresh();
  ok(tx('The numbers are saved.'), back(f, '/app/camp/shuttles'));
}

// ── What the firms owe ──
export async function chargeFirm(f: FormData) {
  const { supabase, user } = await requireActive();
  const camp = str(f, 'camp_id'), month = str(f, 'month'), firms = f.getAll('vendor').map(String);
  if (!firms.length) fail(tx('Tick at least one firm.'));
  for (const v of firms) { const { error } = await supabase.rpc('cp_charge', { p_camp: camp, p_vendor: v, p_month: month }); if (error) fail(error.message); }
  await audit(supabase, user, 'camp_charge', `${camp}:${month}`, { firms: firms.length });
  refresh(); revalidatePath('/app/vendors/claims');
  ok(firms.length === 1 ? tx('Recorded as a receivable from the firm.') : tx('Recorded as receivables from {n} firms.', { n: firms.length }), back(f, '/app/camp/firms'));
}
export async function undoCharge(f: FormData) {
  const { supabase, user } = await requireActive();
  const camp = str(f, 'camp_id'), vendor = str(f, 'vendor'), month = str(f, 'month'), { error } = await supabase.rpc('cp_charge_undo', { p_camp: camp, p_vendor: vendor, p_month: month });
  if (error) fail(error.message);
  await audit(supabase, user, 'camp_charge_undo', `${camp}:${vendor}:${month}`);
  refresh(); revalidatePath('/app/vendors/claims');
  ok(tx('The receivable was taken back.'), back(f, '/app/camp/firms'));
}

// ── Set-up ──
export async function saveCamp(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id'), row = { project_id: str(f, 'project_id'), name: str(f, 'name'), place: str(f, 'place'), currency: str(f, 'currency') ?? 'TRY', caterer_id: str(f, 'caterer_id'), pay_by: str(f, 'pay_by') ?? 'eaten', manager_id: str(f, 'manager_id'), is_active: !bool(f, 'closed') };
  if (!row.project_id || !row.name) fail(tx('A camp needs a name and a project.'));
  const r = id ? await supabase.from('cp_camps').update(row).eq('id', id).select('id') : await supabase.from('cp_camps').insert(row).select('id');
  must(r);
  const camp = (r.data as { id: string }[])[0].id;
  await audit(supabase, user, id ? 'camp_change' : 'camp_create', camp);
  refresh();
  ok(id ? tx('Saved') : tx('The camp is open. Now add its rooms.'), `/app/camp/setup?c=${camp}`);
}
export async function addRooms(f: FormData) {
  const { supabase } = await requireActive();
  const camp = str(f, 'camp_id'), { data, error } = await supabase.rpc('cp_add_rooms', { p_camp: camp, p_block: str(f, 'block'), p_from: num(f, 'floor_from'), p_to: num(f, 'floor_to') ?? num(f, 'floor_from'), p_rooms: num(f, 'rooms'), p_beds: num(f, 'beds'), p_kind: str(f, 'kind') ?? 'worker' });
  if (error) fail(error.message);
  refresh();
  ok(Number(data) ? tx('{n} rooms are added.', { n: Number(data) }) : tx('These rooms are there already.'), `/app/camp/setup?c=${camp}`);
}
export async function saveRoom(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  if (str(f, 'what') === 'delete') must(await supabase.from('cp_rooms').delete().eq('id', id).select('id'));
  else must(await supabase.from('cp_rooms').update({ beds: num(f, 'beds') ?? 1, kind: str(f, 'kind') ?? 'worker', closed: str(f, 'closed') }).eq('id', id).select('id'));
  refresh();
  ok(tx('Saved'), back(f, '/app/camp'));
}
export async function savePrices(f: FormData) {
  const { supabase, user } = await requireActive();
  const camp = str(f, 'camp_id'), rows = ['bed', ...MEALS].map((item) => ({ camp_id: camp, item, cost: moneyIn(f, `cost_${item}`), charge: moneyIn(f, `charge_${item}`) }));
  must(await supabase.from('cp_prices').upsert(rows, { onConflict: 'camp_id,item' }).select('item'));
  await audit(supabase, user, 'camp_prices', camp!);
  refresh();
  ok(tx('Saved'), `/app/camp/setup?c=${camp}`);
}
export async function saveFirm(f: FormData) {
  const { supabase } = await requireActive();
  const camp = str(f, 'camp_id'), vendor = str(f, 'vendor_id');
  if (!vendor) fail(tx('Choose the firm.'));
  if (str(f, 'what') === 'delete') must(await supabase.from('cp_firms').delete().eq('camp_id', camp).eq('vendor_id', vendor).select('vendor_id'));
  else must(await supabase.from('cp_firms').upsert({ camp_id: camp, vendor_id: vendor, beds: num(f, 'beds') ?? 0, pays_beds: bool(f, 'pays_beds'), pays_empty: bool(f, 'pays_empty'), pays_meals: bool(f, 'pays_meals') }, { onConflict: 'camp_id,vendor_id' }).select('vendor_id'));
  refresh();
  ok(tx('Saved'), `/app/camp/setup?c=${camp}`);
}
