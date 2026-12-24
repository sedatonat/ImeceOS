'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive, displayName } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, num, bool } from '@/lib/form';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

const BASE = '/app/warehouse/qc-hold';
const back = (q = ''): never => { revalidatePath(BASE); revalidatePath('/app/warehouse/stock-health'); revalidatePath('/app/warehouse/minimum'); redirect(`${BASE}${q}`); };

/** Put a received line on QC hold. Item, warehouse and quantity limit come from the receipt line (database guard). */
export async function holdLine(f: FormData) {
  const { supabase } = await requireActive();
  const move = str(f, 'receipt_move_id');
  if (!move) fail(tx('Choose a received line.'));
  const { error } = await supabase.from('wh_qc_holds').insert({ receipt_move_id: move, qty: num(f, 'qty') || null, inspection_ref: str(f, 'inspection_ref'), notes: str(f, 'notes') });
  if (error) fail(error.message);
  back();
}

async function ncrNumber(supabase: any) {
  const y = Number(todayIst().slice(0, 4));
  const { count } = await supabase.from('ncr').select('id', { count: 'exact', head: true }).like('number', `NCR-${y}-%`);
  return `NCR-${y}-${String((count ?? 0) + 1).padStart(4, '0')}`;
}

/** Release (accept) or reject a hold. A rejection can open an NCR against the vendor; the NCR flow continues in Quality. */
export async function decideHold(f: FormData) {
  const c = await requireActive();
  const { supabase } = c;
  const id = str(f, 'id')!;
  const status = str(f, 'status') === 'rejected' ? 'rejected' : 'released';
  const { error } = await supabase.from('wh_qc_holds').update({ status, rejected_qty: status === 'rejected' ? num(f, 'rejected_qty') || 0 : 0, notes: str(f, 'notes') ?? undefined }).eq('id', id);
  if (error) fail(error.message);
  if (status === 'rejected' && bool(f, 'open_ncr')) {
    const { data: h } = await supabase.from('v_wh_qc_holds').select('description, unit, rejected_qty, doc_number, po_number, project_id, vendor_id').eq('id', id).single();
    if (h) {
      for (let i = 0; i < 3; i++) {
        const number = (await ncrNumber(supabase)) + (i ? `-${i}` : '');
        const { data: n, error: e } = await supabase.from('ncr').insert({
          number, status: 'open', severity: 'minor', raised_by: displayName(c.profile), created_by: c.user.id,
          title: tx('Rejected at receiving inspection: {d}', { d: h.description }), project_id: h.project_id, vendor_id: h.vendor_id,
          description: tx('Receipt {r} · order {p} · rejected {q} {u}', { r: h.doc_number, p: h.po_number ?? '—', q: h.rejected_qty, u: h.unit }),
        }).select('id').single();
        if (!e) { await supabase.from('wh_qc_holds').update({ ncr_id: n!.id }).eq('id', id); break; }
        if (e.code !== '23505') fail(e.message);
      }
    }
  }
  back();
}

/** Rejected quantity has left (returned to the vendor or scrapped): it no longer blocks stock. */
export async function disposeHold(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('wh_qc_holds').update({ disposed: true }).eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  back('?t=rejected');
}

/** Pending hold put by mistake: remove it. */
export async function removeHold(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('wh_qc_holds').delete().eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  back();
}

/** Company setting (organisation admin): every approved receipt line goes on QC hold automatically. */
export async function saveQcSetting(f: FormData) {
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const { error } = await supabase.from('wh_stock_settings').upsert({ org_id: org, qc_hold_on_receipt: bool(f, 'qc_hold_on_receipt') }, { onConflict: 'org_id' });
  if (error) fail(error.message);
  back();
}
