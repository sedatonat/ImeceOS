'use server';
import { tx } from '@/lib/tx';
import { revalidatePath } from 'next/cache';
import { fail } from '@/lib/fail';
import { str, num, bool } from '@/lib/form';
import { dccAct } from '@/lib/dcc-server';
import { DCC_BASE, DCC_MOD } from '@/lib/dcc';

// Settings (Aconex Setup): companies and members, project participants, distribution rules, lists and field labels, mail types, review outcome sets.

const refresh = (...p: string[]) => { revalidatePath('/app/dcc', 'layout'); p.forEach((x) => revalidatePath(x)); };

// ═════════════════════ SETTINGS ═════════════════════
export async function saveOrg(f: FormData) {
  const c = await dccAct(DCC_MOD.settings, 'edit');
  const id = str(f, 'id');
  const code = (str(f, 'code') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (code.length < 2) fail(tx('Company code must be 2–6 letters/digits (used in numbering).'));
  const row = { code, name: str(f, 'name') ?? code, kind: str(f, 'kind') ?? 'other', vendor_id: str(f, 'vendor_id'), email_domain: str(f, 'email_domain')?.replace(/^@/, '') ?? null, is_active: str(f, 'is_active') !== '0' };
  const { error } = id ? await c.supabase.from('dc_orgs').update(row).eq('id', id) : await c.supabase.from('dc_orgs').insert(row);
  if (error) fail(error.code === '23505' ? tx('This company code is already in use.') : error.message);
  refresh(`${DCC_BASE}/settings`);
}
export async function orgsFromVendors(f: FormData) {
  const c = await dccAct(DCC_MOD.settings, 'edit');
  const pid = str(f, 'project_id');
  let q = c.supabase.from('po').select('vendor_id, vendors(id, name, vendor_type)').not('vendor_id', 'is', null);
  if (pid) q = q.eq('project_id', pid);
  const { data: pos } = await q;
  const { data: have } = await c.supabase.from('dc_orgs').select('code, vendor_id');
  const used = new Set((have ?? []).map((h) => h.code));
  const vend = new Map<string, any>(); (pos ?? []).forEach((p: any) => p.vendors && vend.set(p.vendors.id, p.vendors));
  const rows: any[] = [];
  for (const v of Array.from(vend.values())) {
    if ((have ?? []).some((h) => h.vendor_id === v.id)) continue;
    const base = v.name.toLocaleUpperCase('tr').replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ö/g, 'O').replace(/Ç/g, 'C').replace(/[^A-Z ]/g, '').split(/\s+/).filter((w: string) => w && !['ORNEK', 'AS', 'LTD', 'STI', 'A', 'S'].includes(w));
    let code = (base.map((w: string) => w[0]).join('') + (base[0] ?? 'FRM')).slice(0, 3) || 'FRM';
    for (let i = 2; used.has(code); i++) code = code.slice(0, 3) + i;
    used.add(code);
    rows.push({ code, name: v.name, kind: v.vendor_type === 'subcontractor' ? 'subcontractor' : 'vendor', vendor_id: v.id });
  }
  if (rows.length) { const { error } = await c.supabase.from('dc_orgs').insert(rows); if (error) fail(error.message); }
  refresh(`${DCC_BASE}/settings`);
}
export async function addMember(f: FormData) {
  const c = await dccAct(DCC_MOD.settings, 'edit');
  const user = (str(f, 'user') ?? '').replace(/^u:/, '');
  if (!user) fail(tx('Select a person.'));
  await c.supabase.from('dc_org_members').delete().eq('user_id', user);
  const { error } = await c.supabase.from('dc_org_members').insert({ org_id: str(f, 'org_id'), user_id: user, role: str(f, 'role') ?? 'member' });
  if (error) fail(error.message);
  refresh(`${DCC_BASE}/settings`);
}
export async function removeMember(f: FormData) {
  const c = await dccAct(DCC_MOD.settings, 'edit');
  await c.supabase.from('dc_org_members').delete().eq('org_id', str(f, 'org_id')!).eq('user_id', str(f, 'user_id')!);
  refresh(`${DCC_BASE}/settings`);
}
export async function setProjectOrg(f: FormData) {
  const c = await dccAct(DCC_MOD.settings, 'edit');
  const row = { project_id: str(f, 'project_id')!, org_id: str(f, 'org_id')! };
  if (str(f, 'remove') === '1') await c.supabase.from('dc_project_orgs').delete().match(row);
  else { const { error } = await c.supabase.from('dc_project_orgs').upsert({ ...row, role: str(f, 'role') }); if (error) fail(error.message); }
  refresh(`${DCC_BASE}/settings`);
}
export async function addDistRule(f: FormData) {
  const c = await dccAct(DCC_MOD.settings, 'edit');
  const { error } = await c.supabase.from('dc_dist_rules').insert({ project_id: str(f, 'project_id'), discipline: str(f, 'discipline'), doc_type: str(f, 'doc_type'), org_id: str(f, 'org_id'), user_id: (str(f, 'user') ?? '').replace(/^u:/, '') || null, action: str(f, 'action') ?? 'info' });
  if (error) fail(error.message);
  refresh(`${DCC_BASE}/settings`);
}
export async function removeDistRule(f: FormData) {
  const c = await dccAct(DCC_MOD.settings, 'edit');
  await c.supabase.from('dc_dist_rules').delete().eq('id', str(f, 'id')!);
  refresh(`${DCC_BASE}/settings`);
}

// ───────── Lists and field labels ─────────
export async function saveListItem(f: FormData) {
  const c = await dccAct(DCC_MOD.settings, 'edit');
  const key = str(f, 'list_key'), code = (str(f, 'code') ?? '').toUpperCase().replace(/\s+/g, '_');
  if (!key || !code || !str(f, 'label')) fail(tx('Please enter a code and a name.'));
  const project_id = str(f, 'project_id');
  const row = { project_id, list_key: key, code: key === 'label' ? str(f, 'code')! : code, label: str(f, 'label')!, color: str(f, 'color'), sort: num(f, 'sort') ?? 0, active: true };
  let q = c.supabase.from('dc_lists').select('id').eq('list_key', key).eq('code', row.code);
  q = project_id ? q.eq('project_id', project_id) : q.is('project_id', null);
  const { data: have } = await q.maybeSingle();
  const { error } = have ? await c.supabase.from('dc_lists').update({ label: row.label, color: row.color ?? undefined, active: true, ...(f.has('sort') && row.sort ? { sort: row.sort } : {}) }).eq('id', have.id) : await c.supabase.from('dc_lists').insert(row);
  if (error) fail(error.message);
  refresh(`${DCC_BASE}/settings`);
}
export async function deleteListItem(f: FormData) {
  const c = await dccAct(DCC_MOD.settings, 'edit');
  await c.supabase.from('dc_lists').update({ active: false }).eq('id', str(f, 'id')!);
  refresh(`${DCC_BASE}/settings`);
}

// ───────── Mail types ─────────
/** Type detail fields, one per line: "key | Label | type | required | option1, option2" (type: text, textarea, yesno, date, number, select, list:discipline). */
const parseFields = (txt: string) => txt.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
  const [key, label, type = 'text', req = '', opts = ''] = l.split('|').map((x) => x.trim());
  const isList = type.startsWith('list:');
  return { key: key.replace(/[^a-z0-9_]/gi, '_').toLowerCase(), label: label || key, type: isList ? 'list' : type, ...(isList ? { list: type.slice(5) } : {}), required: /^(evet|e|1|zorunlu|true)$/i.test(req), ...(opts ? { options: opts.split(',').map((x) => x.trim()).filter(Boolean) } : {}) };
});
export async function saveMailType(f: FormData) {
  const c = await dccAct(DCC_MOD.settings, 'edit');
  const code = (str(f, 'code') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  if (code.length < 2 || !str(f, 'label')) fail(tx('Type code (2–8 letters) and name are required; the code appears in the mail number.'));
  const row = { code, label: str(f, 'label')!, en: str(f, 'en'), description: str(f, 'description'), response: str(f, 'response') ?? '', days: num(f, 'days') ?? 0, reply_type: str(f, 'reply_type'), transmittal: bool(f, 'transmittal'), active: !bool(f, 'inactive'), sort: num(f, 'sort') ?? 100, fields: parseFields(str(f, 'fields') ?? '') };
  const { error } = await c.supabase.from('dc_mail_types').upsert(row, { onConflict: 'code' });
  if (error) fail(error.message);
  refresh(`${DCC_BASE}/settings`, `${DCC_BASE}/mail`);
}

// ───────── Review outcome sets ─────────
/** Labels one per line, from least to most severe: "CODE | Label | colour | document status". The bottom line counts as rejection. Max 6. */
export async function saveReviewSet(f: FormData) {
  const c = await dccAct(DCC_MOD.settings, 'edit');
  const labels = (str(f, 'labels') ?? '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const [code, label, color = 'muted', doc_status = ''] = l.split('|').map((x) => x.trim());
    return { code: code.toUpperCase().slice(0, 4), label: (label || code).slice(0, 100), color: ['ok', 'warn', 'danger', 'gold', 'info', 'muted'].includes(color) ? color : 'muted', doc_status: doc_status || null };
  });
  if (!str(f, 'name') || labels.length < 2 || labels.length > 6) fail(tx('A set name and 2–6 labels are required.'));
  const row = { name: str(f, 'name')!, project_id: str(f, 'project_id'), labels, auto_doc_status: bool(f, 'auto_doc_status'), entry_doc_status: str(f, 'entry_doc_status'), is_default: bool(f, 'is_default') };
  const id = str(f, 'id');
  if (row.is_default) {
    const q = c.supabase.from('dc_review_sets').update({ is_default: false }).eq('is_default', true);
    await (row.project_id ? q.eq('project_id', row.project_id) : q.is('project_id', null));
  }
  const { error } = id ? await c.supabase.from('dc_review_sets').update(row).eq('id', id) : await c.supabase.from('dc_review_sets').insert(row);
  if (error) fail(error.message);
  refresh(`${DCC_BASE}/settings`);
}
