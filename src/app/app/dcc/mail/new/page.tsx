import { May } from '@/components/ui';
import { canWrite } from '@/lib/rights';
import { tx } from '@/lib/tx';
import { dccPage, pickerOptions, curProject } from '@/lib/dcc-server';
import { loadCfg, ATTR_KEYS } from '@/lib/dcc-config';
import { fmtDateTime } from '@/lib/format';
import { needsResponse } from '@/lib/dcc';
import Compose, { type ComposeInit } from '../../Compose';
import { projects, senderName } from '../../q';
import { arr } from '../../kit';

const strip = (s: string) => s.replace(/^((RE|FW|CVP|İLT|YNT):\s*)+/i, '');

/** New mail · reply (Reply / Reply All) · forward · draft · transmittal (from the register) · register incoming mail. */
export default async function NewMail(props: { searchParams: Promise<{ type?: string; project?: string; revs?: string | string[]; reply?: string; all?: string; fwd?: string; draft?: string; to?: string | string[]; subject?: string; register?: string; sel?: string | string[] }> }) {
  const sp = await props.searchParams;
  const { supabase: s, user, org } = await dccPage();
  const may = await canWrite(s, ['dc_mail:create']);
  const init: ComposeInit = { mail_type: sp.type, project_id: sp.project || (await curProject()) || undefined, to: arr(sp.to), subject: sp.subject, registered: sp.register === '1' };
  let lock = false;
  let revIds = arr(sp.revs).length ? arr(sp.revs) : arr(sp.sel);

  const base = sp.reply || sp.fwd || sp.draft;
  if (base) {
    const { data: m } = await s.from('dc_mail').select('*, dc_orgs(name), sender:profiles!dc_mail_from_user_fkey(first_name, last_name, email), rcp:dc_mail_recipients!dc_mail_recipients_mail_id_fkey(kind, user_id, org_id, responded_at), dc_mail_docs(revision_id)').eq('id', base).maybeSingle();
    if (m) {
      init.project_id = m.project_id; lock = true;
      init.attrs = m.attributes ?? {};
      const cfg0 = await loadCfg(s, m.project_id);
      const quote = `${m.number} · ${fmtDateTime(m.sent_at ?? m.created_at)} · ${m.registered ? m.details?.ext_from : senderName(m)} (${m.dc_orgs?.name})\n${m.subject}\n\n${m.body ?? ''}`;
      if (sp.draft) {
        Object.assign(init, { draft_id: m.id, mail_type: m.mail_type, subject: m.subject, body: m.body ?? '', response_type: m.response_type ?? '', due_date: m.due_date ?? '', purpose: m.purpose ?? undefined, parent_id: m.parent_id ?? undefined, is_response: m.is_response, confidential: m.confidential, details: m.details ?? {}, reply_type: m.reply_type !== 'original' ? m.reply_type : undefined });
        lock = false;
        for (const k of ['to', 'cc', 'bcc'] as const) (init as any)[k] = (m.rcp ?? []).filter((r: any) => r.kind === k && r.user_id).map((r: any) => `u:${r.user_id}`);
        revIds = (m.dc_mail_docs ?? []).map((d: any) => d.revision_id);
        const { data: at } = await s.from('attachments').select('storage_path, file_name, size_bytes').eq('doc_type', 'dc_mail').eq('doc_id', m.id);
        init.files = (at ?? []).map((a) => ({ path: a.storage_path, name: a.file_name, size: a.size_bytes ?? undefined }));
      } else if (sp.reply) {
        const back = m.registered ? [] : m.from_user && m.from_user !== user.id ? [`u:${m.from_user}`] : [`o:${m.from_org}`];
        const others = sp.all ? (m.rcp ?? []).filter((r: any) => r.kind === 'to' && r.user_id && r.user_id !== user.id).map((r: any) => `u:${r.user_id}`) : [];
        const ccs = sp.all ? (m.rcp ?? []).filter((r: any) => r.kind === 'cc' && r.user_id && r.user_id !== user.id).map((r: any) => `u:${r.user_id}`) : [];
        const mineOpen = (m.rcp ?? []).some((r: any) => r.kind === 'to' && !r.responded_at && (r.user_id === user.id || r.org_id === org.id));
        Object.assign(init, { parent_id: m.id, reply_type: 'reply', mail_type: cfg0.mtype(m.mail_type)?.reply_type ?? 'RES', subject: `${tx('RE:')} ${strip(m.subject)}`, to: Array.from(new Set([...back, ...others])), cc: ccs, quote, parent_label: tx('Mail being replied to · {number}', { number: m.number }), is_response: needsResponse(m.response_type) && mineOpen, response_type: '' });
      } else {
        Object.assign(init, { parent_id: m.id, reply_type: 'forward', mail_type: m.mail_type, subject: `${tx('FW:')} ${strip(m.subject)}`, quote, parent_label: tx('Forwarded mail · {number}', { number: m.number }), purpose: m.purpose ?? undefined, details: m.details ?? {} });
        revIds = (m.dc_mail_docs ?? []).map((d: any) => d.revision_id);
        const { data: at } = await s.from('attachments').select('storage_path, file_name, size_bytes').eq('doc_type', 'dc_mail').eq('doc_id', m.id);
        init.files = (at ?? []).map((a) => ({ path: a.storage_path, name: a.file_name, size: a.size_bytes ?? undefined }));
      }
    }
  }

  // Documents selected in the register → transmittal
  if (revIds.length) {
    const { data: rv } = await s.from('dc_revisions').select('id, rev, doc_status, purpose, revision_date, dc_documents!dc_revisions_document_id_fkey(project_id, number, title, discipline, doc_type)').in('id', revIds);
    init.docs = (rv ?? []).map((r: any) => ({ id: r.id, number: r.dc_documents?.number, rev: r.rev, title: r.dc_documents?.title, status: r.doc_status ?? '', date: r.revision_date }));
    const first: any = rv?.[0]?.dc_documents;
    if (first) init.project_id = first.project_id;
    if (!base) {
      init.mail_type = init.mail_type ?? 'TRN';
      if (!init.subject) init.subject = (rv ?? []).length === 1 ? `${first?.number} rev ${rv![0].rev} · ${first?.title}` : `${tx('{n} documents', { n: (rv ?? []).length })} · ${Array.from(new Set((rv ?? []).map((r: any) => r.dc_documents?.discipline).filter(Boolean))).join(', ')}`;
      init.purpose = (rv ?? [])[0]?.purpose ?? undefined;
      if (!init.to?.length && init.project_id) {
        const { data: rules } = await s.from('dc_dist_rules').select('discipline, doc_type, org_id, user_id, action').eq('project_id', init.project_id);
        const hit = (rules ?? []).filter((r) => (rv ?? []).some((x: any) => (!r.discipline || r.discipline === x.dc_documents?.discipline) && (!r.doc_type || r.doc_type === x.dc_documents?.doc_type)) && r.org_id !== org.id);
        init.to = Array.from(new Set(hit.filter((r) => r.action === 'action').map((r) => (r.user_id ? `u:${r.user_id}` : `o:${r.org_id}`))));
        init.cc = Array.from(new Set(hit.filter((r) => r.action === 'info').map((r) => (r.user_id ? `u:${r.user_id}` : `o:${r.org_id}`))));
      }
    }
  }
  const [pj, opts, cfg] = await Promise.all([projects(s), pickerOptions(s, init.project_id), loadCfg(s, init.project_id)]);
  const lists: Record<string, any[]> = {};
  for (const k of ['reason_for_issue', 'discipline', 'doc_type', 'doc_status', 'category', ...ATTR_KEYS.mail]) lists[k] = cfg.list(k);
  return (
    <May write={may('dc_mail:create')}><Compose projects={pj} options={opts} init={init} lockProject={lock}
      cfg={{ types: cfg.mtypes, lists, attrs: ATTR_KEYS.mail.map((k) => ({ key: k, label: cfg.attr(k) })) }} /></May>
  );
}
