'use server';
import { tx } from '@/lib/tx';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { fail } from '@/lib/fail';
import { str, bool } from '@/lib/form';
import { audit } from '@/lib/audit';
import { dccAct, docEvent } from '@/lib/dcc-server';
import { sdSubmitted } from '@/lib/dcc-sd';
import { DCC_BASE, DCC_MOD, pad } from '@/lib/dcc';
import { todayIst } from '@/lib/day';

// Document register operations (Aconex Documents): add / update (supersede), placeholder, edit metadata, lock, retire, restore an old version.

const all = (f: FormData, k: string) => f.getAll(k).map((v) => v.toString().trim()).filter(Boolean);
const refresh = (...p: string[]) => { revalidatePath('/app/dcc', 'layout'); p.forEach((x) => revalidatePath(x)); };
const nextRev = (revs: string[]) => {
  if (!revs.length) return '00';
  const last = [...revs].sort((a, b) => a.localeCompare(b, 'tr', { numeric: true })).at(-1)!;
  if (/^\d+$/.test(last)) return String(Number(last) + 1).padStart(last.length, '0');
  if (/^[A-Y]$/i.test(last)) return String.fromCharCode(last.toUpperCase().charCodeAt(0) + 1);
  return `${last}.1`;
};

export type URow = {
  number?: string; title?: string; rev?: string; doc_status?: string; discipline?: string; doc_type?: string; category?: string; author?: string; print_size?: string;
  revision_date?: string; date_created?: string; purpose?: string; wps_code?: string; area?: string; description?: string; comments?: string; confidential?: boolean;
  vendor_doc_no?: string; vendor_rev?: string; contractor_doc_no?: string; contractor_rev?: string; package_no?: string; tag_no?: string; planned_submission?: string;
  attrs?: Record<string, string>; path?: string; name?: string; size?: number; mime?: string; placeholder?: boolean;
};

/** Register (Aconex Register / Update): each row is a new document or a new revision / version of an existing one; a row without a file is a placeholder. */
export async function registerDocs(f: FormData) {
  const c = await dccAct(DCC_MOD.docs, 'create');
  const s = c.supabase;
  const project_id = str(f, 'project_id');
  if (!project_id) fail(tx('Select a project.'));
  let rows: URow[] = [];
  try { rows = JSON.parse(str(f, 'rows') ?? '[]'); } catch { fail(tx('Could not read the rows.')); }
  if (!rows.length) fail(tx('Add at least one file or row.'));
  const docId = str(f, 'doc_id'), sdItem = str(f, 'sd_item');
  const { data: pj } = await s.from('projects').select('job_no').eq('id', project_id!).single();
  const out: string[] = [];
  const events: any[] = [];
  // All rows are checked before the first one is written: a refusal half-way would leave the rows above it registered, and the next try would register them again.
  const nos = rows.flatMap((r) => r.number?.trim().toUpperCase() || []);
  const locked = s.from('dc_documents').select('number, locked_by').eq('locked', true);
  const { data: held } = docId ? await locked.eq('id', docId) : await locked.eq('project_id', project_id!).eq('owner_org_id', c.org.id).in('number', nos);
  const shut = (held ?? []).find((d) => d.locked_by !== c.user.id);
  if (shut) fail(tx('{number}: document is locked; it cannot be updated until the person who locked it unlocks it.', { number: shut.number }));
  for (const r of rows) {
    if (r.path && !r.path.startsWith('dcc/')) fail(tx('Invalid file path.'));
    const missing = [!r.title?.trim() && !docId ? tx('title') : '', !r.doc_status ? tx('status') : ''].filter(Boolean);
    if (missing.length) fail(tx('{row}: missing information ({list}).', { row: r.number || r.name || tx('Row'), list: missing.join(', ') }));
  }
  for (const r of rows) {
    let doc: any = null;
    if (docId) ({ data: doc } = await s.from('dc_documents').select('id, number, title, status').eq('id', docId).single());
    else if (r.number?.trim()) ({ data: doc } = await s.from('dc_documents').select('id, number, title, status').eq('project_id', project_id!).eq('owner_org_id', c.org.id).eq('number', r.number.trim().toUpperCase()).maybeSingle());
    if (!doc) {
      const disc = r.discipline || 'GEN', type = r.doc_type || 'DWG';
      const number = r.number?.trim().toUpperCase() || `${pj?.job_no}-${disc}-${type}-${pad(Number((await s.rpc('dc_next', { p_project: project_id, p_org: c.org.id, p_code: `DOC-${disc}-${type}` })).data), 4)}`;
      const { data, error } = await s.from('dc_documents').insert({ project_id, owner_org_id: c.org.id, number, title: r.title!.trim(), discipline: disc, doc_type: type, wps_code: r.wps_code || null, area: r.area || null, confidential: !!r.confidential }).select('id, number, title, status').single();
      if (error) fail(`${number}: ${error.message}`);
      doc = data;
    } else {
      const patch: any = { updated_at: new Date().toISOString() };
      if (r.title?.trim() && r.title.trim() !== doc.title) patch.title = r.title.trim();
      if (r.discipline) patch.discipline = r.discipline;
      if (r.doc_type) patch.doc_type = r.doc_type;
      if (doc.status === 'void') patch.status = 'active';
      await s.from('dc_documents').update(patch).eq('id', doc.id);
    }
    const { data: prev } = await s.from('dc_revisions').select('id, rev, version, placeholder, state').eq('document_id', doc.id).order('created_at', { ascending: false });
    const rev = r.rev?.trim().toUpperCase() || nextRev(Array.from(new Set((prev ?? []).map((p) => p.rev))));
    const meta = {
      doc_status: r.doc_status || null, title: r.title?.trim() || null, author: r.author || null, print_size: r.print_size || null, category: r.category || null, attrs: r.attrs ?? {},
      vendor_doc_no: r.vendor_doc_no || null, vendor_rev: r.vendor_rev || null, contractor_doc_no: r.contractor_doc_no || null, contractor_rev: r.contractor_rev || null,
      package_no: r.package_no || null, tag_no: r.tag_no || null, comments: r.comments || null, date_created: r.date_created || null, planned_submission: r.planned_submission || null,
      revision_date: r.revision_date || todayIst(), purpose: r.purpose || null, description: r.description || null,
    };
    // If there is a placeholder of the same revision, the file goes onto it
    const ph = (prev ?? []).find((p) => p.rev === rev && p.placeholder);
    let revId: string;
    if (ph && r.path) {
      const { error } = await s.from('dc_revisions').update({ ...meta, placeholder: false, state: 'current', file_name: r.name ?? null, storage_path: r.path, size_bytes: r.size ?? null, mime: r.mime ?? null }).eq('id', ph.id);
      if (error) fail(`${doc.number} rev ${rev}: ${error.message}`);
      revId = ph.id;
      events.push({ document_id: doc.id, revision_id: revId, event: 'registered', detail: `rev ${rev} · ${tx('file uploaded to placeholder')}`, org_id: c.org.id });
    } else {
      const version = Math.max(0, ...(prev ?? []).filter((p) => p.rev === rev).map((p) => p.version)) + 1;
      const { data: nr, error } = await s.from('dc_revisions').insert({ document_id: doc.id, rev, version, state: 'current', placeholder: !r.path, file_name: r.name ?? null, storage_path: r.path ?? null, size_bytes: r.size ?? null, mime: r.mime ?? null, ...meta }).select('id').single();
      if (error) fail(`${doc.number} rev ${rev}: ${error.message}`);
      revId = nr!.id;
      events.push({ document_id: doc.id, revision_id: revId, event: !r.path ? 'placeholder' : (prev ?? []).length ? 'superseded' : 'registered', detail: `rev ${rev}${version > 1 ? ` · ${tx('version {n}', { n: version })}` : ''}`, org_id: c.org.id });
    }
    out.push(revId);
  }
  await docEvent(s, events);
  await audit(s, c.user, 'dc_upload', tx('{n} documents', { n: rows.length }), { project_id });
  if (sdItem) await sdSubmitted(c, sdItem, out, str(f, 'comments_out'));
  refresh(`${DCC_BASE}/documents`);
  const next = str(f, 'next');
  const q = out.map((x) => `revs=${x}`).join('&');
  if (sdItem) redirect(`${DCC_BASE}/supplier/items?ok=sunuldu`);
  if (next === 'transmit') redirect(`${DCC_BASE}/mail/new?type=TRN&project=${project_id}&${q}`);
  if (next === 'workflow') redirect(`${DCC_BASE}/workflows/new?${q}`);
  if (docId) redirect(`${DCC_BASE}/documents/${docId}?ok=revizyon`);
  redirect(`${DCC_BASE}/documents?ok=${out.length}`);
}

/** Edit metadata: document fields + current version fields. As in Aconex the change is written to history. */
export async function editMeta(f: FormData) {
  const c = await dccAct(DCC_MOD.docs, 'edit');
  const s = c.supabase;
  const id = str(f, 'doc_id')!;
  const { data: d } = await s.from('dc_documents').select('id, locked, locked_by, current_rev_id').eq('id', id).single();
  if (d?.locked && d.locked_by !== c.user.id) fail(tx('The document is locked.'));
  const { error } = await s.from('dc_documents').update({ title: str(f, 'title'), discipline: str(f, 'discipline'), doc_type: str(f, 'doc_type'), wps_code: str(f, 'wps_code'), area: str(f, 'area'), confidential: bool(f, 'confidential'), updated_at: new Date().toISOString() }).eq('id', id);
  if (error) fail(error.message);
  const rev = str(f, 'rev_id') ?? d?.current_rev_id;
  if (rev) {
    const attrs: Record<string, string> = {};
    for (const k of ['doc_attr1', 'doc_attr2', 'doc_attr3', 'doc_attr4']) { const v = str(f, k); if (v) attrs[k] = v; }
    await s.from('dc_revisions').update({
      doc_status: str(f, 'doc_status'), author: str(f, 'author'), print_size: str(f, 'print_size'), category: str(f, 'category'), attrs,
      vendor_doc_no: str(f, 'vendor_doc_no'), vendor_rev: str(f, 'vendor_rev'), contractor_doc_no: str(f, 'contractor_doc_no'), contractor_rev: str(f, 'contractor_rev'),
      package_no: str(f, 'package_no'), tag_no: str(f, 'tag_no'), comments: str(f, 'comments'), revision_date: str(f, 'revision_date') ?? undefined, date_created: str(f, 'date_created'), planned_submission: str(f, 'planned_submission'),
    }).eq('id', rev);
  }
  await docEvent(s, [{ document_id: id, revision_id: rev, event: 'edited', detail: tx('Details changed'), org_id: c.org.id }]);
  refresh(`${DCC_BASE}/documents/${id}`);
  redirect(`${DCC_BASE}/documents/${id}?ok=duzenlendi`);
}

/** Selected documents: lock / unlock / retire / put back in use. */
export async function bulkDocs(f: FormData) {
  const op = str(f, 'op');
  const c = await dccAct(DCC_MOD.docs, op === 'void' ? 'delete' : 'edit');
  const s = c.supabase;
  const revs = all(f, 'revs');
  const docIds = all(f, 'doc_id');
  const { data: rv } = revs.length ? await s.from('dc_revisions').select('document_id').in('id', revs) : { data: [] as any[] };
  const ids = Array.from(new Set([...docIds, ...(rv ?? []).map((r: any) => r.document_id)]));
  if (!ids.length) fail(tx('First select documents in the register.'));
  const now = new Date().toISOString();
  if (op === 'lock') await s.from('dc_documents').update({ locked: true, locked_by: c.user.id, locked_at: now }).in('id', ids).eq('owner_org_id', c.org.id);
  if (op === 'unlock') { let q = s.from('dc_documents').update({ locked: false, locked_by: null, locked_at: null }).in('id', ids); if (!c.org.is_home) q = q.eq('locked_by', c.user.id); await q; }
  if (op === 'void') await s.from('dc_documents').update({ status: 'void', updated_at: now }).in('id', ids).eq('owner_org_id', c.org.id);
  if (op === 'restore') await s.from('dc_documents').update({ status: 'active', updated_at: now }).in('id', ids).eq('owner_org_id', c.org.id);
  const ev = { lock: 'locked', unlock: 'unlocked', void: 'no_longer_in_use', restore: 'restored' }[op ?? ''];
  if (ev) await docEvent(s, ids.map((d) => ({ document_id: d, event: ev, org_id: c.org.id })));
  await audit(s, c.user, `dc_doc_${op}`, tx('{n} documents', { n: ids.length }));
  refresh(`${DCC_BASE}/documents`, ...ids.map((d) => `${DCC_BASE}/documents/${d}`));
}

/** Make an old version current (Aconex "Restore a previous version"). */
export async function restoreVersion(f: FormData) {
  const c = await dccAct(DCC_MOD.docs, 'edit');
  const s = c.supabase;
  const id = str(f, 'rev_id')!;
  const { data: r } = await s.from('dc_revisions').select('document_id, rev, version').eq('id', id).single();
  if (!r) fail(tx('Version not found.'));
  await s.from('dc_revisions').update({ state: 'superseded' }).eq('document_id', r!.document_id).eq('state', 'current');
  await s.from('dc_revisions').update({ state: 'current' }).eq('id', id);
  await s.from('dc_documents').update({ current_rev_id: id, updated_at: new Date().toISOString() }).eq('id', r!.document_id);
  await docEvent(s, [{ document_id: r!.document_id, revision_id: id, event: 'version_restored', detail: `rev ${r!.rev} · ${tx('version {n}', { n: r!.version })}`, org_id: c.org.id }]);
  refresh(`${DCC_BASE}/documents/${r!.document_id}`);
}

/** Auto update transmittal (Aconex "Auto Update Transmitted Documents"): companies that received an old revision of the selected documents. */
export async function autoUpdateTargets(f: FormData) {
  const c = await dccAct(DCC_MOD.docs, 'view');
  const s = c.supabase;
  const revs = all(f, 'revs');
  if (!revs.length) fail(tx('First select documents.'));
  const { data: rv } = await s.from('dc_revisions').select('id, document_id').in('id', revs);
  const docIds = (rv ?? []).map((r) => r.document_id);
  const { data: sh } = await s.from('dc_shares').select('org_id, revision_id, document_id').in('document_id', docIds);
  const orgs = Array.from(new Set((sh ?? []).filter((x) => !revs.includes(x.revision_id) && x.org_id !== c.org.id).map((x) => x.org_id)));
  if (!orgs.length) fail(tx('No other company has received an old revision of the selected documents.'));
  redirect(`${DCC_BASE}/mail/new?type=TRN&${revs.map((r) => `revs=${r}`).join('&')}&${orgs.map((o) => `to=o:${o}`).join('&')}&subject=${encodeURIComponent(tx('Current revisions (auto update)'))}`);
}

/** Upload screen: whether document numbers exist in the register (for the Update label). */
export async function lookupNumbers(projectId: string, numbers: string[]) {
  const c = await dccAct(DCC_MOD.docs, 'view');
  const ns = Array.from(new Set(numbers.map((n) => n.trim().toUpperCase()).filter(Boolean))).slice(0, 300);
  if (!projectId || !ns.length) return {} as Record<string, { id: string; title: string; discipline: string | null; doc_type: string | null; revs: string[]; locked: boolean }>;
  const { data: docs } = await c.supabase.from('dc_documents').select('id, number, title, discipline, doc_type, locked, locked_by').eq('project_id', projectId).eq('owner_org_id', c.org.id).in('number', ns);
  const { data: revs } = (docs ?? []).length ? await c.supabase.from('dc_revisions').select('document_id, rev').in('document_id', (docs ?? []).map((d) => d.id)) : { data: [] as any[] };
  const out: Record<string, any> = {};
  for (const d of docs ?? []) out[d.number] = { id: d.id, title: d.title, discipline: d.discipline, doc_type: d.doc_type, revs: Array.from(new Set((revs ?? []).filter((r: any) => r.document_id === d.id).map((r: any) => r.rev))), locked: d.locked && d.locked_by !== c.user.id };
  return out;
}
