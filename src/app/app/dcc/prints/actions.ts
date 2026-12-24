'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { num, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { todayIst } from '@/lib/supply-chain-server';
import { tx } from '@/lib/tx';

const refresh = () => { revalidatePath('/app/dcc/prints'); revalidatePath('/app/site/print', 'layout'); };
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };
const copies = (f: FormData) => Math.min(200, Math.max(1, Math.round(num(f, 'copies') ?? 1)));

/** Several drawings to one place in one go; each gets its own label. */
export async function handOut(f: FormData) {
  const { supabase, user } = await requireActive();
  const docs = f.getAll('doc').map(String), project = str(f, 'project_id');
  if (!docs.length) fail(tx('Tick at least one drawing.'));
  const revs = new Map(docs.map((d) => [d, str(f, `rev_${d}`)]));
  if ([...revs.values()].some((v) => !v)) fail(tx('This document has no revision for the site yet.'));
  if (!str(f, 'location_id') && !str(f, 'place') && !str(f, 'holder')) fail(tx('Say where the copy goes or who takes it.'));
  const r = await supabase.from('dc_prints').insert(docs.map((d) => ({ document_id: d, project_id: project, revision_id: revs.get(d), copies: copies(f), location_id: str(f, 'location_id'), place: str(f, 'place'), holder: str(f, 'holder'), holder_id: str(f, 'holder_id'), handed_on: str(f, 'handed_on') ?? todayIst() }))).select('id');
  must(r);
  const ids = (r.data as { id: string }[]).map((x) => x.id);
  await audit(supabase, user, 'prints_out', ids[0], { n: ids.length });
  refresh();
  ok(tx('{n} prints were handed out. Print their labels and stick them on.', { n: ids.length }), `/app/dcc/prints?p=${project}&labels=${ids.join(',')}`);
}
/** The copy came back or was destroyed. With `again` the valid revision goes to the same place and hand. */
export async function takeBack(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, again = str(f, 'again'), to = str(f, 'back');
  const { data: p } = await supabase.from('dc_prints').select('document_id, project_id, copies, location_id, place, holder, holder_id, returned_on').eq('id', id).maybeSingle();
  if (!p) return fail(tx('Record not found'));
  if (!p.returned_on) must(await supabase.from('dc_prints').update({ returned_on: todayIst(), returned_by: user.id }).eq('id', id).select('id'));
  let label = '';
  if (again) {
    const r = await supabase.from('dc_prints').insert({ document_id: p.document_id, project_id: p.project_id, copies: p.copies, location_id: p.location_id, place: p.place, holder: p.holder, holder_id: p.holder_id, revision_id: again, handed_on: todayIst() }).select('id').maybeSingle();
    must(r); label = (r.data as { id: string }).id;
  }
  await audit(supabase, user, again ? 'print_replace' : 'print_back', id);
  refresh();
  const url = to && /^\/app\/(dcc\/prints|site\/print)(\/|\?|$)/.test(to) ? to : '/app/dcc/prints';
  ok(again ? tx('The old copy is closed and the new one is written to the same place.') : tx('The copy came back.'), label ? `/app/dcc/prints?p=${p.project_id}&labels=${label}` : url);
}
