import { fail } from '@/lib/fail';
import { audit } from '@/lib/audit';
import { nextNo, expand, orgOfUsers, projectUsers, dccNotify, who, type Ctx } from '@/lib/dcc-server';
import { DCC_BASE, purposeLabel, needsResponse } from '@/lib/dcc';
import { loadCfg } from '@/lib/dcc-config';
import { tx } from './tx';
import { fmtDay } from './format';

// Creating mail (server internal; not a server action, only actions.ts calls it).
const uniq = <T,>(a: T[]) => Array.from(new Set(a));
export type DFile = { path: string; name: string; size?: number; mime?: string };
export type MailInput = {
  project_id: string; mail_type: string; subject: string; body?: string | null; to: string[]; cc?: string[]; bcc?: string[];
  response_type?: string | null; due_date?: string | null; purpose?: string | null; confidential?: boolean; broadcast?: boolean; pinned_until?: string | null;
  attributes?: Record<string, string>; parent_id?: string | null; is_response?: boolean; revs?: string[]; files?: DFile[]; links?: { type: string; ref: string; label: string }[];
  status?: 'sent' | 'draft'; details?: Record<string, string>; reply_type?: 'original' | 'reply' | 'forward'; hard_copy?: string[];
  registered?: { ext_from: string; ext_ref?: string | null; ext_date?: string | null } | null;
};

/** Creates the mail: number, recipients (expanded to people), documents (shared with recipient companies), attachments, links, response tracking, notification. */
export async function createMail(c: Ctx, m: MailInput) {
  const s = c.supabase;
  const cfg = await loadCfg(s, m.project_id);
  const t = cfg.mtype(m.mail_type);
  if (!t) fail(tx('Select a mail type.'));
  if (!m.subject?.trim()) fail(tx('Enter a subject.'));
  const draft = m.status === 'draft';
  const tl = t!.label;
  if (!draft) for (const fd of t!.fields) if (fd.required && !m.details?.[fd.key]) fail(tx('{type}: “{field}” is required.', { type: tl, field: fd.label }));
  if (m.registered && !m.registered.ext_from?.trim()) fail(tx('Enter the sender (company / person) of the incoming letter.'));
  // Recipients
  const kinds: ('to' | 'cc' | 'bcc')[] = ['to', 'cc', 'bcc'];
  const people = new Map<string, 'to' | 'cc' | 'bcc'>();
  for (const k of kinds) for (const [u] of Array.from((await expand(s, (m as any)[k] ?? [])).entries())) if (!people.has(u)) people.set(u, k);
  if (m.broadcast) for (const u of await projectUsers(s, m.project_id)) if (!people.has(u)) people.set(u, 'to');
  people.delete(c.user.id);
  if (!draft && !people.size) fail(tx('Select at least one recipient (person, company or team).'));
  if (!draft && needsResponse(m.response_type) && !m.due_date) fail(tx('Enter a response date when a response is expected.'));
  if (!draft && t!.transmittal && m.mail_type === 'TRN' && !(m.revs ?? []).length) fail(tx('Select at least one document for a transmittal.'));
  if (!draft && t!.transmittal && (m.revs ?? []).length && !m.purpose) fail(tx('Select the reason for issue.'));
  const number = draft ? `DRAFT-${crypto.randomUUID().slice(0, 8)}` : await nextNo(s, m.project_id, c.org, m.mail_type);
  const { data: mail, error } = await s.from('dc_mail').insert({
    project_id: m.project_id, number, mail_type: m.mail_type, subject: m.subject.trim(), body: m.body ?? null, from_user: c.user.id, from_org: c.org.id,
    parent_id: m.parent_id ?? null, status: draft ? 'draft' : 'sent', response_type: m.response_type || null, due_date: m.due_date || null, purpose: m.purpose || null,
    confidential: !!m.confidential, broadcast: !!m.broadcast, pinned_until: m.pinned_until || null, attributes: m.attributes ?? {}, is_response: !!m.is_response,
    details: { ...(m.details ?? {}), ...(m.registered ? { ext_from: m.registered.ext_from } : {}) }, reply_type: m.reply_type ?? 'original',
    registered: !!m.registered, registered_by: m.registered ? c.user.id : null, external_ref: m.registered?.ext_ref || null, external_date: m.registered?.ext_date || null,
  }).select('id, number, thread_id').single();
  if (error) fail(error.message);
  const id = mail!.id;
  const orgMap = await orgOfUsers(s, Array.from(people.keys()));
  const hc = new Set((m.hard_copy ?? []).map((x) => x.replace(/^u:/, '')));
  const rcp = Array.from(people.entries()).map(([u, kind]) => ({ mail_id: id, kind, user_id: u, org_id: orgMap.get(u)!, hard_copy: hc.has(u) })).filter((r) => r.org_id);
  if (rcp.length) { const { error: e } = await s.from('dc_mail_recipients').insert(rcp); if (e) fail(e.message); }
  // Documents
  const revs = uniq(m.revs ?? []);
  if (revs.length) {
    const { data: rv } = await s.from('dc_revisions').select('id, document_id').in('id', revs);
    await s.from('dc_mail_docs').insert((rv ?? []).map((r, i) => ({ mail_id: id, revision_id: r.id, document_id: r.document_id, sort: i })));
    if (!draft) {
      const orgs = uniq(rcp.map((r) => r.org_id)).filter((o) => o !== c.org.id);
      const sh = orgs.flatMap((o) => (rv ?? []).map((r) => ({ revision_id: r.id, document_id: r.document_id, org_id: o, mail_id: id })));
      if (sh.length) await s.from('dc_shares').upsert(sh, { onConflict: 'revision_id,org_id', ignoreDuplicates: true });
    }
  }
  // Attachments and links
  const fl = m.files ?? [];
  if (fl.length) await s.from('attachments').insert(fl.map((x) => ({ doc_type: 'dc_mail', doc_id: id, category: 'mail', file_name: x.name, storage_path: x.path, size_bytes: x.size ?? null, uploaded_by: c.user.id })));
  if (m.links?.length) await s.from('dc_mail_links').upsert(m.links.map((l) => ({ mail_id: id, link_type: l.type, ref: l.ref, label: l.label })), { onConflict: 'mail_id,link_type,ref', ignoreDuplicates: true });
  if (draft) return { id, number };

  // Response: closes my / my company's pending state on the parent mail
  if (m.parent_id) {
    const { data: parent } = await s.from('dc_mail').select('id, number, subject, from_user, from_org').eq('id', m.parent_id).maybeSingle();
    if (parent && m.is_response) {
      await s.from('dc_mail_recipients').update({ responded_at: new Date().toISOString(), response_mail_id: id }).eq('mail_id', parent.id).is('responded_at', null).or(`user_id.eq.${c.user.id},org_id.eq.${c.org.id}`);
    }
    if (parent?.from_user) await dccNotify(s, { event: 'dc_response', userIds: [parent.from_user], actorId: c.user.id, title: tx('Reply to your mail {parent} · {number}', { parent: parent.number, number }), body: `${who(c)} (${c.org.name}): ${m.subject}`, link: `${DCC_BASE}/mail/${id}`, rows: [[tx('Letter'), number], [tx('Subject'), m.subject]] });
  }
  const ev = m.mail_type === 'TRN' ? 'dc_transmittal' : m.mail_type === 'NOT' ? 'dc_notice' : 'dc_mail';
  const exp = needsResponse(m.response_type) ? tx('Response expected by {date}', { date: fmtDay(m.due_date) }) : '';
  await dccNotify(s, {
    event: ev, userIds: rcp.map((r) => r.user_id), actorId: c.user.id,
    title: `${number} · ${m.subject}`, body: `${m.registered ? tx('Incoming external letter registered ({from}).', { from: m.registered.ext_from }) : tx('{who} ({org}) sent you: {type}.', { who: who(c), org: c.org.name, type: tl.toLowerCase() })}${exp ? `\n${exp}` : ''}`,
    link: `${DCC_BASE}/mail/${id}`, rows: [[tx('Type'), tl], [tx('Sender'), `${who(c)} · ${c.org.name}`], ...(m.purpose ? [[tx('Purpose'), purposeLabel(m.purpose)] as [string, string]] : []), ...(revs.length ? [[tx('Controlled document'), tx('{n} pcs', { n: revs.length })] as [string, string]] : []), ...(m.due_date ? [[tx('Response date'), m.due_date] as [string, string]] : [])],
  });
  await audit(s, c.user, 'dc_mail_send', number, { type: m.mail_type, to: rcp.length });
  return { id, number };
}

