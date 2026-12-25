'use server';
import { revalidatePath } from 'next/cache';
import { recall } from '@/lib/recall';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { loadCrews } from '@/lib/site-day-server';
import { num, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { tx } from '@/lib/tx';

const refresh = () => revalidatePath('/app/site/extra', 'layout');
/** A row rule that lets nothing through returns no row and no error: say so. */
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };
const at = (id: string | null) => `/app/site/extra?id=${id}`;

export async function saveTicket(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id');
  let lines: unknown[] = [];
  try { const l = JSON.parse(String(f.get('lines') ?? '[]')); if (Array.isArray(l)) lines = l; } catch { /* no lines: the database says so */ }
  const p = { project: str(f, 'project_id'), side: str(f, 'side'), vendor: str(f, 'vendor_id'), day: str(f, 'work_date'), crew: str(f, 'crew'), place: str(f, 'place'), work: str(f, 'work'), asked_by: str(f, 'asked_by'), instruction: str(f, 'instruction_id'), lines };
  if (!p.project) fail(tx('Choose the project.'));
  if (p.side === 'firm' && !p.vendor) fail(tx('Choose the firm.'));
  const from = p.instruction;
  await recall(() => loadCrews(supabase), async () => { if (from) await supabase.from('ct_instructions').select('place, instruction, given_by').eq('id', from); },
    async () => { if (id) await supabase.from('st_tickets').select('crew, place, work, asked_by, st_ticket_lines(what)').eq('id', id); });
  const { data, error } = await supabase.rpc('st_ticket_save', { p_id: id, p });
  if (error) fail(error.message);
  if (!id) await audit(supabase, user, 'st_ticket_new', String(data), { project: p.project, side: p.side });
  refresh();
  ok(id ? tx('Saved') : tx('The ticket is written. Have it signed today.'), at(String(data)));
}
/** Signed on the screen, or on paper with the name of who signed. */
export async function signTicket(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), path = str(f, 'signature'), paper = str(f, 'how') === 'paper';
  if (!paper && !path) fail(tx('The box is empty: ask them to sign first.'));
  if (!str(f, 'signer')) fail(tx('Write the name of the person who signs.'));
  must(await supabase.from('st_tickets').update({ status: 'signed', signer: str(f, 'signer'), signer_role: str(f, 'signer_role'), signed_at: new Date().toISOString(), signed_how: paper ? 'paper' : 'screen', signature: paper ? null : path, reason: null }).eq('id', id!).in('status', ['open', 'refused']).select('id'));
  await audit(supabase, user, 'st_ticket_sign', id!, { signer: str(f, 'signer'), how: paper ? 'paper' : 'screen' });
  refresh();
  ok(tx('The ticket is signed.'), at(id));
}
export async function closeTicket(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), to = str(f, 'to') === 'refused' ? 'refused' : 'dropped';
  if (!str(f, 'reason')) fail(tx('Write the reason in one sentence.'));
  must(await supabase.from('st_tickets').update({ status: to, reason: str(f, 'reason') }).eq('id', id!).neq('status', 'passed').select('id'));
  await audit(supabase, user, `st_ticket_${to}`, id!, { reason: str(f, 'reason') });
  refresh();
  ok(to === 'refused' ? tx('Noted. Send the text to them today.') : tx('The ticket is closed.'), at(id));
}
export async function deleteTicket(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  must(await supabase.from('st_tickets').delete().eq('id', id).select('id'));
  await audit(supabase, user, 'st_ticket_delete', id, {});
  refresh();
  ok(tx('The ticket is deleted.'), '/app/site/extra');
}
/** Prices of the lines, and with the second button the change that comes out of them. */
export async function priceTicket(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  const prices = [...f.keys()].filter((k) => k.startsWith('rate:')).flatMap((k) => { const rate = num(f, k); return rate === null ? [] : [{ line_id: k.slice(5), rate }]; });
  const markup_pct = num(f, 'markup_pct') ?? 0;
  if (prices.length) must(await supabase.from('st_ticket_prices').upsert(prices, { onConflict: 'line_id' }).select('line_id'));
  if (f.has('markup_pct')) must(await supabase.from('st_tickets').update({ markup_pct }).eq('id', id).select('id'));
  if (!str(f, 'pass')) { refresh(); ok(tx('Saved'), at(id)); }
  const { data, error } = await supabase.rpc('st_ticket_pass', { p_id: id, p_work: str(f, 'wps_code') ?? '', p_event: str(f, 'event_id') });
  if (error) fail(error.message);
  await audit(supabase, user, 'st_ticket_pass', id, { event: data });
  refresh(); revalidatePath('/app/cost/changes'); revalidatePath('/app/contracts', 'layout');
  ok(tx('The ticket is now part of a change.'), at(id));
}
