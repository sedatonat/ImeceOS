'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { fail } from '@/lib/fail';
import { str, bool } from '@/lib/form';
import { audit } from '@/lib/audit';
import { dccAct, docEvent } from '@/lib/dcc-server';
import { createMail, type MailInput, type DFile } from '@/lib/dcc-mail';
import { DCC_BASE, DCC_MOD } from '@/lib/dcc';

// Yazışma işlemleri (Aconex Mail): gönder, taslak, gelen yazı kaydı, kapat (close-out), okundu/okunmadı, kayıtlı arama.

const all = (f: FormData, k: string) => f.getAll(k).map((v) => v.toString().trim()).filter(Boolean);
const refresh = (...p: string[]) => { revalidatePath('/app/dcc', 'layout'); p.forEach((x) => revalidatePath(x)); };
const files = (f: FormData): DFile[] => { try { const v = JSON.parse(str(f, 'files') ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x?.path === 'string' && x.path.startsWith('dcc/')) : []; } catch { return []; } };

/** Yazı formunda doküman arama: kayıt defterindeki güncel revizyonlar (benim firmamın + bana transmittal ile gelenler). */
export async function searchRevs(projectId: string, q: string) {
  const c = await dccAct(DCC_MOD.mail, 'view');
  const t = q.replace(/[%_,()*]/g, ' ').trim();
  if (t.length < 2) return [];
  let dq = c.supabase.from('dc_documents').select('id, number, title, current_rev_id').eq('status', 'active').or(`number.ilike.%${t}%,title.ilike.%${t}%`).limit(20);
  if (projectId) dq = dq.eq('project_id', projectId);
  const { data: docs } = await dq;
  const { data: revs } = await c.supabase.from('dc_revisions').select('id, rev, version, doc_status, document_id, state, created_at').in('document_id', (docs ?? []).map((d) => d.id).concat('00000000-0000-0000-0000-000000000000')).neq('state', 'void').order('created_at', { ascending: false });
  return (docs ?? []).map((d) => {
    const r = (revs ?? []).find((x) => x.id === d.current_rev_id) ?? (revs ?? []).find((x) => x.document_id === d.id);
    return r ? { id: r.id, label: `${d.number} · rev ${r.rev} · ${d.title}`, number: d.number, rev: r.rev, title: d.title, status: r.doc_status ?? '' } : null;
  }).filter(Boolean) as { id: string; label: string; number: string; rev: string; title: string; status: string }[];
}

/** Yeni yazı / cevap / iletme / gelen yazı kaydı. */
export async function sendMail(f: FormData) {
  const c = await dccAct(DCC_MOD.mail, 'create');
  const project_id = str(f, 'project_id');
  if (!project_id) fail('Proje seçin.');
  const attributes: Record<string, string> = {};
  for (const k of ['mail_attr1', 'mail_attr2', 'mail_attr3', 'mail_attr4']) { const v = str(f, k); if (v) attributes[k] = v; }
  const details: Record<string, string> = {};
  for (const [k, v] of Array.from(f.entries())) if (k.startsWith('d_') && v.toString().trim()) details[k.slice(2)] = v.toString().trim();
  const links: MailInput['links'] = [];
  for (const po of (str(f, 'link_po') ?? '').split(/[,\s]+/).filter(Boolean)) {
    const { data } = await c.supabase.from('po').select('id, number, title').ilike('number', `%${po}%`).limit(1);
    if (data?.[0]) links.push({ type: 'po', ref: data[0].id, label: `${data[0].number} · ${data[0].title}` });
  }
  const registered = bool(f, 'registered');
  const intent = str(f, 'intent') === 'draft' ? 'draft' : 'sent';
  const reply = str(f, 'reply_type');
  const r = await createMail(c, {
    project_id: project_id!, mail_type: str(f, 'mail_type') ?? 'GEN', subject: str(f, 'subject') ?? '', body: f.get('body')?.toString() ?? null,
    to: all(f, 'to'), cc: all(f, 'cc'), bcc: all(f, 'bcc'), response_type: str(f, 'response_type'), due_date: str(f, 'due_date'), purpose: str(f, 'purpose'),
    confidential: bool(f, 'confidential'), broadcast: bool(f, 'broadcast'), pinned_until: str(f, 'pinned_until'), attributes, details,
    parent_id: str(f, 'parent_id'), is_response: reply === 'reply' && bool(f, 'is_response'), reply_type: (reply === 'reply' || reply === 'forward' ? reply : 'original') as any,
    revs: all(f, 'revs'), files: files(f), links, status: intent, hard_copy: all(f, 'hard_copy'),
    registered: registered ? { ext_from: str(f, 'ext_from') ?? '', ext_ref: str(f, 'ext_ref'), ext_date: str(f, 'ext_date') } : null,
  });
  const draft = str(f, 'draft_id');
  if (draft && intent === 'sent') {
    await c.supabase.from('attachments').delete().eq('doc_type', 'dc_mail').eq('doc_id', draft);
    await c.supabase.from('dc_mail').delete().eq('id', draft).eq('status', 'draft');
  }
  // Transmittal ile giden dokümanlar olay günlüğüne
  if (intent === 'sent' && all(f, 'revs').length) {
    const { data: rv } = await c.supabase.from('dc_revisions').select('id, document_id').in('id', all(f, 'revs'));
    await docEvent(c.supabase, (rv ?? []).map((x) => ({ document_id: x.document_id, revision_id: x.id, event: 'transmitted', detail: r.number, org_id: c.org.id })));
  }
  refresh(`${DCC_BASE}/mail`, `${DCC_BASE}/tasks`);
  redirect(intent === 'draft' ? `${DCC_BASE}/mail?box=draft&ok=taslak` : `${DCC_BASE}/mail/${r.id}?ok=${registered ? 'kayit' : 'gonderildi'}`);
}

export async function deleteDraft(f: FormData) {
  const c = await dccAct(DCC_MOD.mail, 'create');
  const id = str(f, 'mail_id')!;
  await c.supabase.from('attachments').delete().eq('doc_type', 'dc_mail').eq('doc_id', id);
  await c.supabase.from('dc_mail').delete().eq('id', id).eq('status', 'draft');
  refresh(`${DCC_BASE}/mail`);
  redirect(`${DCC_BASE}/mail?box=draft`);
}

/** Close-out: gönderen firma "başka işlem gerekmez" der; tüm alıcıların durumu Kapatıldı olur. */
export async function closeOut(f: FormData) {
  const c = await dccAct(DCC_MOD.mail, 'edit');
  const id = str(f, 'mail_id')!;
  const reopen = str(f, 'reopen') === '1';
  const { error } = await c.supabase.from('dc_mail').update(reopen ? { closed_at: null, closed_by: null } : { closed_at: new Date().toISOString(), closed_by: c.user.id }).eq('id', id).eq('from_org', c.org.id);
  if (error) fail(error.message);
  await audit(c.supabase, c.user, reopen ? 'dc_mail_reopen' : 'dc_mail_close', id);
  refresh(`${DCC_BASE}/mail/${id}`, `${DCC_BASE}/mail`);
}

/** Alıcı cevabı sistem dışında verdi / işlem tamam (kendi satırını kapatır). */
export async function markResponded(f: FormData) {
  const c = await dccAct(DCC_MOD.mail, 'edit');
  const id = str(f, 'mail_id')!;
  await c.supabase.from('dc_mail_recipients').update({ responded_at: new Date().toISOString() }).eq('mail_id', id).eq('user_id', c.user.id).is('responded_at', null);
  refresh(`${DCC_BASE}/mail/${id}`);
}

export async function markUnread(f: FormData) {
  const c = await dccAct(DCC_MOD.mail, 'view');
  await c.supabase.from('dc_mail_recipients').update({ read_at: null }).eq('mail_id', str(f, 'mail_id')!).eq('user_id', c.user.id);
  refresh(`${DCC_BASE}/mail`);
  redirect(`${DCC_BASE}/mail`);
}

/** Arama listesinde seçili yazılar: okundu / okunmadı / kapat. */
export async function bulkMail(f: FormData) {
  const c = await dccAct(DCC_MOD.mail, 'view');
  const ids = all(f, 'sel');
  if (!ids.length) fail('Önce listeden yazı seçin.');
  const op = str(f, 'op');
  if (op === 'read') await c.supabase.from('dc_mail_recipients').update({ read_at: new Date().toISOString() }).in('mail_id', ids).eq('user_id', c.user.id).is('read_at', null);
  if (op === 'unread') await c.supabase.from('dc_mail_recipients').update({ read_at: null }).in('mail_id', ids).eq('user_id', c.user.id);
  if (op === 'close') {
    const e = await dccAct(DCC_MOD.mail, 'edit');
    await e.supabase.from('dc_mail').update({ closed_at: new Date().toISOString(), closed_by: c.user.id }).in('id', ids).eq('from_org', c.org.id).is('closed_at', null);
  }
  refresh(`${DCC_BASE}/mail`);
}

/** Kayıtlı arama (Save Search As…). */
export async function saveSearch(f: FormData) {
  const c = await dccAct(DCC_MOD.mail, 'view');
  const name = str(f, 'name');
  const module = str(f, 'module') ?? 'documents';
  if (!name) fail('Arama adı yazın.');
  const { error } = await c.supabase.from('dc_saved_searches').insert({ name, module, query: str(f, 'query') ?? '' });
  if (error) fail(error.message);
  refresh(`${DCC_BASE}/${module === 'workflows' ? 'workflows' : module}`);
}
export async function deleteSearch(f: FormData) {
  const c = await dccAct(DCC_MOD.mail, 'view');
  await c.supabase.from('dc_saved_searches').delete().eq('id', str(f, 'id')!);
  refresh(`${DCC_BASE}/documents`, `${DCC_BASE}/mail`, `${DCC_BASE}/workflows`);
}

/** Dağıtım kuralları (Aconex distribution rules): seçili dokümanların disiplin / türüne göre önerilen alıcılar. */
export async function distFor(projectId: string, revIds: string[]) {
  const c = await dccAct(DCC_MOD.mail, 'view');
  const { data: rules } = await c.supabase.from('dc_dist_rules').select('discipline, doc_type, org_id, user_id, action').eq('project_id', projectId);
  if (!rules?.length) return { to: [] as string[], cc: [] as string[], n: 0 };
  const { data: rv } = revIds.length ? await c.supabase.from('dc_revisions').select('dc_documents!dc_revisions_document_id_fkey(discipline, doc_type)').in('id', revIds) : { data: [] as any[] };
  const docs = (rv ?? []).map((r: any) => r.dc_documents);
  const hit = rules.filter((r) => !docs.length ? !r.discipline && !r.doc_type : docs.some((d: any) => (!r.discipline || r.discipline === d?.discipline) && (!r.doc_type || r.doc_type === d?.doc_type)));
  const val = (r: any) => (r.user_id ? `u:${r.user_id}` : `o:${r.org_id}`);
  return { to: Array.from(new Set(hit.filter((r) => r.action === 'action').map(val))), cc: Array.from(new Set(hit.filter((r) => r.action !== 'action').map(val))), n: hit.length };
}
