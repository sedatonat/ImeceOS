'use server';
import { tx } from '@/lib/tx';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { fail } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { audit } from '@/lib/audit';
import { dccAct } from '@/lib/dcc-server';
import { createMail } from '@/lib/dcc-mail';
import { sdSubmitted } from '@/lib/dcc-sd';
import { DCC_BASE, DCC_MOD, VDRL_TEMPLATE, today, addDays } from '@/lib/dcc';

// Supplier documents (Aconex Supplier Documents): package, items, request, submission marking, cancel.

const all = (f: FormData, k: string) => f.getAll(k).map((v) => v.toString().trim()).filter(Boolean);
const refresh = (...p: string[]) => { revalidatePath('/app/dcc', 'layout'); p.forEach((x) => revalidatePath(x)); };

export async function savePackage(f: FormData) {
  const c = await dccAct(DCC_MOD.supplier, 'create');
  const s = c.supabase;
  const id = str(f, 'id');
  const project_id = str(f, 'project_id');
  const number = str(f, 'number');
  if (!project_id || !number) fail(tx('Project and package number are required.'));
  if (!str(f, 'supplied_by')) fail(tx('Select the supplier company (Supplied by).'));
  let po_id: string | null = null;
  const poNo = str(f, 'po');
  if (poNo) { const { data } = await s.from('po').select('id').ilike('number', poNo).limit(1); po_id = data?.[0]?.id ?? null; }
  const activate = str(f, 'intent') === 'activate';
  const row: any = {
    project_id, number, description: str(f, 'description'), owner_org: c.org.id, supplied_by: str(f, 'supplied_by'), send_to: all(f, 'send_to'), recipients: all(f, 'recipients'),
    supplier_days: num(f, 'supplier_days') ?? 14, review_days: num(f, 'review_days') ?? 10, template_id: str(f, 'template_id'), po_id,
    ...(activate ? { status: 'active', activated_at: new Date().toISOString() } : {}),
  };
  const { data, error } = id ? await s.from('dc_sd_packages').update(row).eq('id', id).select('id').single() : await s.from('dc_sd_packages').insert(row).select('id').single();
  if (error) fail(error.code === '23505' ? tx('This project already has that package number.') : error.message);
  await audit(s, c.user, activate ? 'dc_sd_activate' : 'dc_sd_save', number!);
  refresh(`${DCC_BASE}/supplier`);
  redirect(`${DCC_BASE}/supplier/${data!.id}?ok=${activate ? 'aktif' : 'kaydedildi'}`);
}

/** Requested document rows of a package: one by one, the standard list, or the existing VDRL items of the order. */
export async function addItems(f: FormData) {
  const c = await dccAct(DCC_MOD.supplier, 'create');
  const s = c.supabase;
  const pkgId = str(f, 'package_id')!;
  const { data: k } = await s.from('dc_sd_packages').select('id, project_id, supplied_by, po_id, supplier_days').eq('id', pkgId).single();
  if (!k) fail(tx('Package not found.'));
  const { data: have } = await s.from('vdr_items').select('code').eq('package_id', pkgId);
  const used = new Set((have ?? []).map((h) => h.code));
  const nextCode = () => { let i = used.size + 1; while (used.has(`V${String(i).padStart(2, '0')}`)) i++; const x = `V${String(i).padStart(2, '0')}`; used.add(x); return x; };
  const base = { package_id: pkgId, project_id: k!.project_id, vendor_org_id: k!.supplied_by, po_id: k!.po_id };
  let rows: any[] = [];
  if (str(f, 'mode') === 'template') rows = VDRL_TEMPLATE.filter((t) => !used.has(t.code)).map((t) => ({ ...base, code: t.code, title: t.title, doc_type: t.doc_type, required_for: t.required_for, required_date: addDays(today(), t.weeks * 7), due_date: addDays(today(), t.weeks * 7) }));
  else if (str(f, 'mode') === 'po' && k!.po_id) {
    await s.from('vdr_items').update({ package_id: pkgId, vendor_org_id: k!.supplied_by, project_id: k!.project_id }).eq('po_id', k!.po_id).is('package_id', null);
  } else {
    if (!str(f, 'title')) fail(tx('Enter the document title.'));
    const due = str(f, 'required_date') ?? addDays(today(), k!.supplier_days ?? 14);
    rows = [{ ...base, code: str(f, 'code') ?? nextCode(), title: str(f, 'title'), discipline: str(f, 'discipline'), doc_type: str(f, 'doc_type'), required_for: str(f, 'required_for') ?? 'IFA', required_date: due, due_date: due }];
  }
  if (rows.length) { const { error } = await s.from('vdr_items').insert(rows); if (error) fail(error.message); }
  refresh(`${DCC_BASE}/supplier/${pkgId}`);
}

/** Request documents: selected items become "Submission required" and a request mail goes to the supplier. */
export async function requestItems(f: FormData) {
  const c = await dccAct(DCC_MOD.supplier, 'edit');
  const s = c.supabase;
  const pkgId = str(f, 'package_id')!;
  const ids = all(f, 'sel');
  if (!ids.length) fail(tx('Select the items to request.'));
  const { data: k } = await s.from('dc_sd_packages').select('*').eq('id', pkgId).single();
  if (k?.status !== 'active') fail(tx('Activate the package first.'));
  const { data: items } = await s.from('vdr_items').select('id, code, title, required_date, submission_status, submissions').in('id', ids).eq('package_id', pkgId);
  const common = str(f, 'required_date');
  const list = (items ?? []).filter((x) => x.submission_status === 'not_started' || x.submission_status === 'canceled');
  if (!list.length) fail(tx('The selected items have already been requested or completed.'));
  for (const it of list) {
    const due = common ?? it.required_date ?? addDays(today(), k!.supplier_days ?? 14);
    await s.from('vdr_items').update({ submission_status: 'submission_required', status: 'expected', required_date: due, due_date: due, requested_at: new Date().toISOString() }).eq('id', it.id);
  }
  await s.from('dc_sd_history').insert(list.map((it) => ({ item_id: it.id, cycle: (it.submissions ?? 0) + 1, event: 'requested', by_org: c.org.id, note: common ?? it.required_date })));
  const first = list.map((it) => common ?? it.required_date ?? addDays(today(), k!.supplier_days ?? 14)).sort()[0];
  const lines = list.map((it) => `• ${it.code} · ${it.title} — ${common ?? it.required_date ?? ''}`).join('\n');
  await createMail(c, {
    project_id: k!.project_id, mail_type: 'GEN', subject: tx('Document request · {number} · {n} documents', { number: k!.number, n: list.length }),
    body: tx('Under package {number} ({description}) please submit the documents below by the dates given.\n\n{lines}\n\nSubmit via: DCC › Supplier documents › Awaiting submission.', { number: k!.number, description: k!.description ?? '', lines }),
    to: (k!.send_to as string[]).length ? (k!.send_to as string[]) : [`o:${k!.supplied_by}`], response_type: 'action', due_date: first,
    links: [{ type: 'vdr', ref: pkgId, label: k!.number }],
  });
  refresh(`${DCC_BASE}/supplier/${pkgId}`);
  redirect(`${DCC_BASE}/supplier/${pkgId}?ok=istendi`);
}

/** The supplier sent the document outside the system (e-mail, paper): mark the item as submitted (Mark as Submitted). */
export async function markSubmitted(f: FormData) {
  const c = await dccAct(DCC_MOD.supplier, 'edit');
  const ids = all(f, 'sel');
  if (!ids.length) fail(tx('Select items.'));
  for (const id of ids) await sdSubmitted(c, id, [], str(f, 'note') ?? tx('Received outside the system (marked)'));
  refresh(`${DCC_BASE}/supplier/${str(f, 'package_id')}`);
}
export async function cancelItems(f: FormData) {
  const c = await dccAct(DCC_MOD.supplier, 'edit');
  const ids = all(f, 'sel');
  if (!ids.length) fail(tx('Select items.'));
  await c.supabase.from('vdr_items').update({ submission_status: 'canceled', status: 'cancelled' }).in('id', ids);
  await c.supabase.from('dc_sd_history').insert(ids.map((id) => ({ item_id: id, event: 'canceled', by_org: c.org.id })));
  refresh(`${DCC_BASE}/supplier/${str(f, 'package_id')}`);
}
export async function setItemDate(f: FormData) {
  const c = await dccAct(DCC_MOD.supplier, 'edit');
  const ids = all(f, 'sel');
  const d = str(f, 'required_date');
  if (!ids.length || !d) fail(tx('Select items and a date.'));
  await c.supabase.from('vdr_items').update({ required_date: d, due_date: d }).in('id', ids);
  refresh(`${DCC_BASE}/supplier/${str(f, 'package_id')}`);
}
export async function closePackage(f: FormData) {
  const c = await dccAct(DCC_MOD.supplier, 'edit');
  const id = str(f, 'package_id')!;
  await c.supabase.from('dc_sd_packages').update({ status: str(f, 'reopen') === '1' ? 'active' : 'closed' }).eq('id', id);
  refresh(`${DCC_BASE}/supplier/${id}`, `${DCC_BASE}/supplier`);
}
