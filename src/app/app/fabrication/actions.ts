'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { KINDS, parsePieces, type Kind } from '@/lib/fabrication';
import { fail, ok } from '@/lib/fail';
import { between, bool, num, str } from '@/lib/form';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const refresh = () => revalidatePath('/app/fabrication', 'layout');
/** A row rule that lets nothing through returns no row and no error: say so. */
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };
const back = (f: FormData, to: string) => { const v = str(f, 'back'); return v && /^\/app\/fabrication(\/|\?|$)/.test(v) ? v : to; };
const text = <K extends string>(f: FormData, ...keys: K[]) => Object.fromEntries(keys.map((k) => [k, str(f, k)])) as Record<K, string | null>;
const picked = (f: FormData) => { const ids = f.getAll('piece').map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x)); if (!ids.length) fail(tx('Tick at least one piece.')); return ids; };

// ── Shop jobs ──
export async function saveJob(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), kind = str(f, 'kind') as Kind, order = str(f, 'po')?.toUpperCase(), row = { ...text(f, 'title', 'vendor_id', 'due_on', 'note'), kind, has_cut: kind !== 'precast' && bool(f, 'has_cut'), has_coat: bool(f, 'has_coat'), po_id: null as string | null };
  if (!row.title || !KINDS.includes(kind)) fail(tx('Write what is to be made.'));
  const project = str(f, 'project_id');
  if (!id && !project) fail(tx('Choose the project.'));
  if (order) {
    const { data } = await supabase.from('po').select('id, vendor_id').eq('number', order).maybeSingle();
    if (!data) fail(tx('Order {n} was not found.', { n: order }));
    row.po_id = data!.id; row.vendor_id ??= data!.vendor_id;
  }
  const r = await (id ? supabase.from('fb_lots').update({ ...row, updated_by: user.id, updated_at: new Date().toISOString() }).eq('id', id).select('id') : supabase.from('fb_lots').insert({ ...row, project_id: project }).select('id'));
  must(r);
  refresh();
  ok(tx('Saved'), `/app/fabrication?job=${r.data![0].id}${id ? '' : '&paste=1'}`);
}
export async function closeJob(f: FormData) {
  const { supabase, user } = await requireActive(), on = str(f, 'on');
  must(await supabase.from('fb_lots').update({ closed_on: on, updated_by: user.id, updated_at: new Date().toISOString() }).eq('id', str(f, 'id')!).select('id'));
  refresh();
  ok(on ? tx('The job is closed.') : tx('The job is open again.'), back(f, '/app/fabrication'));
}
export async function dropJob(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  must(await supabase.from('fb_lots').delete().eq('id', id).select('id'));
  await audit(supabase, user, 'fb_lot_delete', id, {});
  refresh();
  ok(tx('Deleted.'), '/app/fabrication');
}
export async function pastePieces(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { rows, skipped, error } = parsePieces(f.get('text')?.toString() ?? '');
  if (error) fail(error);
  const { data, error: e } = await supabase.rpc('fb_pieces_save', { p_lot: id, p_rows: rows });
  if (e) fail(e.message);
  const r = data as { added: number; changed: number; zones: number };
  await audit(supabase, user, 'fb_pieces', id, r);
  refresh();
  ok([tx('{a} pieces added, {b} brought up to date.', { a: r.added, b: r.changed }), r.zones ? tx('{n} erection zones were opened for them.', { n: r.zones }) : '', skipped ? tx('{n} rows without a mark were left out.', { n: skipped }) : ''].filter(Boolean).join(' '), `/app/fabrication?job=${id}`);
}

// ── Pieces ──
const run = async (f: FormData, fn: string, args: Record<string, unknown>, done: (n: number) => string, to = '/app/fabrication/pieces') => {
  const { supabase, user } = await requireActive(), { data, error } = await supabase.rpc(fn, args);
  if (error) fail(error.message);
  await audit(supabase, user, fn, String([Object.values(args)[0]].flat()[0]), { n: data });
  refresh();
  ok(done(Number(data)), back(f, to));
};
export const stepPieces = async (f: FormData) => run(f, 'fb_step', { p_ids: picked(f), p: text(f, 'to', 'on', 'note') }, (n) => tx('{n} pieces went on.', { n }));
export const backPieces = async (f: FormData) => run(f, 'fb_back', { p_ids: picked(f) }, () => tx('Taken one step back.'));
export const fixPieces = async (f: FormData) => run(f, 'fb_fix', { p_ids: picked(f), p_what: str(f, 'what') }, (n) => tx('{n} pieces stand still until they are corrected.', { n }));
export const releasePieces = async (f: FormData) => run(f, 'fb_fixed', { p_ids: picked(f), p_note: str(f, 'what'), p_rev: bool(f, 'rev') }, (n) => tx('{n} pieces may go on.', { n }));
export const revisionFits = async (f: FormData) => run(f, 'fb_rev_fits', { p_ids: picked(f), p_note: str(f, 'what') }, (n) => tx('{n} pieces follow the valid revision now.', { n }));
export const dropPieces = async (f: FormData) => run(f, 'fb_piece_drop', { p_ids: picked(f) }, (n) => tx('{n} pieces deleted.', { n }));
export async function savePiece(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id'), lot = str(f, 'lot_id'), seq = between(f, 'seq', tx('Place in the order of erection'), 0), weight_kg = num(f, 'weight_kg'), drawing = str(f, 'drawing'), p = { ...text(f, 'mark', 'name', 'size', 'zone_id', 'line', 'note'), seq, weight_kg };
  const { data: old } = await (id ? supabase.from('fb_pieces').select('project_id').eq('id', id).maybeSingle() : supabase.from('fb_lots').select('project_id').eq('id', lot!).maybeSingle());
  if (!old) fail(tx('Record not found'));
  let document_id: string | null = null;
  if (drawing) {
    const { data } = await supabase.from('dc_documents').select('id').eq('project_id', old!.project_id).ilike('number', drawing.replace(/[%_\\]/g, '\\$&')).limit(1);
    if (!data?.length) fail(tx('Drawing {n} is not in the register of this project.', { n: drawing }));
    document_id = data![0].id;
  }
  if (id) { const { error } = await supabase.rpc('fb_piece_save', { p_id: id, p: { ...p, document_id } }); if (error) fail(error.message); }
  else {
    const zone = p.zone_id ? (await supabase.from('fb_zones').select('name').eq('id', p.zone_id).maybeSingle()).data?.name : null;
    const { error } = await supabase.rpc('fb_pieces_save', { p_lot: lot, p_rows: [{ mark: p.mark, name: p.name, size: p.size, weight: weight_kg, seq, zone, drawing, line: p.line, note: p.note }] });
    if (error) fail(error.message);
  }
  refresh();
  ok(tx('Saved'), back(f, '/app/fabrication/pieces'));
}

// ── Loads ──
export async function putOnLoad(f: FormData) {
  const { supabase, user } = await requireActive(), ids = picked(f);
  let load = str(f, 'load_id');
  if (!load) {
    const { data, error } = await supabase.rpc('fb_load_save', { p: text(f, 'project_id') });
    if (error) fail(error.message);
    load = data as string;
  }
  const { data: n, error } = await supabase.rpc('fb_load_put', { p_load: load, p_ids: ids });
  if (error) { if (!str(f, 'load_id')) await supabase.rpc('fb_load_back', { p_load: load }); fail(error.message); } // no empty load stays behind
  await audit(supabase, user, 'fb_load_put', load!, { n });
  refresh();
  ok(tx('{n} pieces are on the load. Enter the truck when it is known.', { n: Number(n) }), `/app/fabrication/loads?id=${load}`);
}
export async function saveLoad(f: FormData) {
  const { supabase } = await requireActive(), { data, error } = await supabase.rpc('fb_load_save', { p: text(f, 'id', 'project_id', 'planned_on', 'plate', 'driver', 'truck_id', 'note') });
  if (error) fail(error.message);
  refresh();
  ok(tx('Saved'), `/app/fabrication/loads?id=${data}`);
}
export const takeOff = async (f: FormData) => run(f, 'fb_load_put', { p_load: str(f, 'id'), p_ids: picked(f), p_on: false }, (n) => tx('{n} pieces were taken off the load.', { n }), '/app/fabrication/loads');
export const sendLoad = async (f: FormData) => run(f, 'fb_load_send', { p_load: str(f, 'id'), p_on: str(f, 'on') }, (n) => tx('The load has left with {n} pieces.', { n }), '/app/fabrication/loads');
export async function arriveLoad(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, said = [...f.entries()].filter(([k]) => k.startsWith('r_')).map(([k, v]) => ({ id: k.slice(2), was: String(v), what: str(f, `w_${k.slice(2)}`) }));
  if (said.some((x) => x.was === 'damaged' && !x.what)) fail(tx('Write what is damaged.'));
  const { error } = await supabase.rpc('fb_load_arrive', { p_load: id, p: { on: str(f, 'on'), missing: said.filter((x) => x.was === 'missing').map((x) => x.id), damaged: said.filter((x) => x.was === 'damaged').map(({ id: piece, what }) => ({ id: piece, what })) } });
  if (error) fail(error.message);
  await audit(supabase, user, 'fb_load_arrive', id, { missing: said.filter((x) => x.was === 'missing').length, damaged: said.filter((x) => x.was === 'damaged').length });
  refresh();
  ok(tx('The arrival is entered.'), `/app/fabrication/loads?id=${id}`);
}
export async function backLoad(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { data, error } = await supabase.rpc('fb_load_back', { p_load: id });
  if (error) fail(error.message);
  await audit(supabase, user, 'fb_load_back', id, { was: data });
  refresh();
  ok(data === 'load' ? tx('Deleted.') : data === 'arrival' ? tx('The arrival is taken back: the load is on the road.') : tx('The departure is taken back: the load stands in the yard.'), data === 'load' ? '/app/fabrication/loads' : `/app/fabrication/loads?id=${id}`);
}

// ── Erection zones ──
export async function saveZone(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), per_day = num(f, 'per_day'), row = { ...text(f, 'name', 'crane_on', 'crane_id', 'activity_id', 'location_id', 'note'), per_day }, project = str(f, 'project_id');
  if (!row.name) fail(tx('Write the name of the zone.'));
  if (!id && !project) fail(tx('Choose the project.'));
  if (per_day !== null && !(per_day > 0 && per_day <= 1000)) fail(tx('The pieces a crane sets in a day are a number between 1 and 1,000.'));
  const r = await (id ? supabase.from('fb_zones').update({ ...row, updated_by: user.id, updated_at: new Date().toISOString() }).eq('id', id).select('id') : supabase.from('fb_zones').insert({ ...row, project_id: project }).select('id'));
  must(r);
  refresh();
  ok(tx('Saved'), `/app/fabrication/zones?id=${r.data![0].id}`);
}
export async function dropZone(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  must(await supabase.from('fb_zones').delete().eq('id', id).select('id'));
  await audit(supabase, user, 'fb_zone_delete', id, {});
  refresh();
  ok(tx('Deleted.'), '/app/fabrication/zones');
}
