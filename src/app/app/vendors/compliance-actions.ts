'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { orgPath } from '@/lib/storage-path';
import { tx } from '@/lib/tx';

// Vendor documents (W3-07) and prequalification (W3-08), 0093. The database checks the rights and the decision rules.
const back = (id: string) => revalidatePath(`/app/vendors/${id}`);
const MAX = 15 * 1024 * 1024;

export async function addVendorDoc(f: FormData) {
  const { supabase, user } = await requireActive();
  const vendor_id = str(f, 'vendor_id')!;
  const scope = str(f, 'scope') ?? 'company';
  const row: any = {
    vendor_id, kind: str(f, 'kind'), scope, project_id: scope === 'project' ? str(f, 'project_id') : null, rfq_id: scope === 'rfq' ? str(f, 'rfq_id') : null,
    number: str(f, 'number'), issuer: str(f, 'issuer'), signed_on: str(f, 'signed_on'), valid_until: str(f, 'valid_until'), notes: str(f, 'notes'),
    verified_at: f.get('verified') === 'on' ? new Date().toISOString() : null,
  };
  if (!row.kind) fail(tx('Select the document type.'));
  if (scope === 'project' && !row.project_id) fail(tx('Select the project for a project-scoped document.'));
  if (scope === 'rfq' && !row.rfq_id) fail(tx('Select the RFQ for an RFQ-scoped document.'));
  const file = f.get('file');
  const up = file instanceof File && file.size > 0 ? file : null;
  if (up && up.size > MAX) fail(tx('The file is larger than 15 MB.'));
  const { data, error } = await supabase.from('vendor_documents').insert(row).select('id').single();
  if (error) fail(error.message);
  let note = '';
  if (up) {
    // Same store as other attachments (<org>/vendor_document/<id>/…); opened through /api/file/<attachment id>.
    try {
      const path = await orgPath(supabase, `vendor_document/${data.id}/${Date.now()}-${up.name.replace(/[^\w.\-]+/g, '_')}`);
      const u = await supabase.storage.from('attachments').upload(path, up, { contentType: up.type || 'application/octet-stream' });
      if (u.error) throw u.error;
      const { error: ae } = await supabase.from('attachments').insert({ doc_type: 'vendor_document', doc_id: data.id, category: row.kind, file_name: up.name, storage_path: path, size_bytes: up.size, uploaded_by: user.id });
      if (ae) throw ae;
      await supabase.from('vendor_documents').update({ file_path: path }).eq('id', data.id);
    } catch {
      note = tx(' The file could not be uploaded; the record was saved without it.');
    }
  }
  await audit(supabase, user, 'vendor_document', vendor_id, { kind: row.kind, scope });
  back(vendor_id);
  ok(tx('Document saved.{note}', { note }));
}

export async function verifyVendorDoc(f: FormData) {
  const { supabase } = await requireActive();
  const vendor_id = str(f, 'vendor_id')!;
  const { error } = await supabase.from('vendor_documents').update({ verified_at: new Date().toISOString() }).eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  back(vendor_id);
}

export async function removeVendorDoc(f: FormData) {
  const { supabase, user } = await requireActive();
  const vendor_id = str(f, 'vendor_id')!;
  const { error } = await supabase.from('vendor_documents').delete().eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  await audit(supabase, user, 'vendor_document_remove', vendor_id, { id: str(f, 'id') });
  back(vendor_id);
}

/** Starts a prequalification (pending) for the vendor, optionally for one category. */
export async function startPrequal(f: FormData) {
  const { supabase, user } = await requireActive();
  const vendor_id = str(f, 'vendor_id')!;
  const { error } = await supabase.from('vendor_prequal').insert({ vendor_id, category_code: str(f, 'category_code'), notes: str(f, 'notes') });
  if (error) fail(error.message);
  await audit(supabase, user, 'vendor_prequal_start', vendor_id);
  back(vendor_id);
}

/** Saves the check rows of a pending prequalification (result, evidence document, note). */
export async function savePrequalChecks(f: FormData) {
  const { supabase } = await requireActive();
  const vendor_id = str(f, 'vendor_id')!, prequal_id = str(f, 'prequal_id')!;
  const codes = f.getAll('code').map(String);
  const rows = codes.filter((c) => str(f, 'r_' + c)).map((c) => ({ prequal_id, check_code: c, result: str(f, 'r_' + c), vendor_document_id: str(f, 'd_' + c), note: str(f, 'n_' + c) }));
  const empty = codes.filter((c) => !str(f, 'r_' + c));
  if (rows.length) { const { error } = await supabase.from('vendor_prequal_checks').upsert(rows, { onConflict: 'prequal_id,check_code' }); if (error) fail(error.message); }
  if (empty.length) { const { error } = await supabase.from('vendor_prequal_checks').delete().eq('prequal_id', prequal_id).in('check_code', empty); if (error) fail(error.message); }
  back(vendor_id);
}

/** Decision: approved / conditional / rejected. Approved and conditional set the vendor's "approved until" date (database). */
export async function decidePrequal(f: FormData) {
  const { supabase, user } = await requireActive();
  const vendor_id = str(f, 'vendor_id')!;
  const result = str(f, 'result');
  if (!result || !['approved', 'conditional', 'rejected'].includes(result)) fail(tx('Select a decision.'));
  const months = num(f, 'valid_months');
  const valid_until = result === 'rejected' ? null : str(f, 'valid_until') ?? (months ? new Date(Date.now() + months * 30.44 * 864e5).toISOString().slice(0, 10) : null);
  const { data, error } = await supabase.from('vendor_prequal').update({ result, valid_until, notes: str(f, 'notes') }).eq('id', str(f, 'id')!).select('id');
  if (error) fail(error.message);
  if (!data?.length) fail(tx('You do not have the right to decide.'));
  await audit(supabase, user, 'vendor_prequal_decide', vendor_id, { result });
  back(vendor_id);
}

/** Company prequalification policy: required for activation, validity in months. */
export async function savePrequalPolicy(f: FormData) {
  const { supabase, user } = await requireActive();
  const vendor_id = str(f, 'vendor_id');
  const row = { required_for_activation: f.get('required_for_activation') === 'on', valid_months: Math.min(120, Math.max(1, Math.round(num(f, 'valid_months') ?? 24))) };
  const { data: cur } = await supabase.from('prequal_policy').select('id').maybeSingle();
  const { data, error } = cur ? await supabase.from('prequal_policy').update(row).eq('id', cur.id).select('id') : await supabase.from('prequal_policy').insert(row).select('id');
  if (error) fail(error.message);
  if (!data?.length) fail(tx('You do not have the right to change the prequalification policy.'));
  await audit(supabase, user, 'prequal_policy', 'company', row);
  if (vendor_id) back(vendor_id);
}
