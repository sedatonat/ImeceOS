import type { SupabaseClient } from '@supabase/supabase-js';
import { displayName } from '@/lib/session';
import { needsResponse, today } from '@/lib/dcc';

// Shared queries of the DCC pages (server).
export const MAIL_SEL = 'id, number, mail_type, subject, status, response_type, due_date, purpose, confidential, broadcast, pinned_until, sent_at, created_at, closed_at, from_user, from_org, thread_id, parent_id, project_id, registered, details, reply_type, external_ref, external_date, attributes, projects(job_no, name), dc_orgs(code, name), sender:profiles!dc_mail_from_user_fkey(first_name, last_name, email), rcp:dc_mail_recipients!dc_mail_recipients_mail_id_fkey(kind, user_id, org_id, read_at, responded_at), dc_mail_docs(count)';

export const senderName = (m: any) => (m.sender ? displayName(m.sender) : m.dc_orgs?.name ?? '—');
export const projLabel = (p: any) => (p ? `${p.job_no} · ${p.name}` : '—');

export async function projects(s: SupabaseClient) {
  const { data } = await s.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no');
  return (data ?? []).map((p) => ({ id: p.id, label: `${p.job_no} · ${p.name}` }));
}

/** The person's pending items (menu counts and summary). */
export async function myCounts(s: SupabaseClient, userId: string) {
  const head = { count: 'exact' as const, head: true };
  const [unread, out, tasks, drafts, wf] = await Promise.all([
    s.from('dc_mail_recipients').select('id, dc_mail!dc_mail_recipients_mail_id_fkey!inner(status)', head).eq('user_id', userId).is('read_at', null).eq('dc_mail.status', 'sent'),
    s.from('dc_mail_recipients').select('id, dc_mail!dc_mail_recipients_mail_id_fkey!inner(status, response_type, closed_at, due_date)').eq('user_id', userId).eq('kind', 'to').is('responded_at', null).eq('dc_mail.status', 'sent').is('dc_mail.closed_at', null).in('dc_mail.response_type', ['reply', 'action', 'approval']),
    s.from('dc_review_tasks').select('id, dc_review_steps!inner(due_date)').eq('user_id', userId).eq('status', 'pending'),
    s.from('dc_mail').select('id', head).eq('status', 'draft').eq('from_user', userId),
    s.from('dc_wf_doc_steps').select('id, date_due').contains('assignees', [userId]).eq('status', 'in_progress').limit(2000),
  ]);
  const t = today();
  return {
    unread: unread.count ?? 0,
    outstanding: (out.data ?? []).length,
    overdue: (out.data ?? []).filter((r: any) => r.dc_mail?.due_date && r.dc_mail.due_date < t).length,
    tasks: (wf.data ?? []).length || (tasks.data ?? []).length,
    tasksLate: (wf.data ?? []).filter((r: any) => r.date_due && r.date_due < t).length,
    drafts: drafts.count ?? 0,
  };
}

export const isOpen = (m: any) => m.status === 'sent' && needsResponse(m.response_type) && !m.closed_at && (m.rcp ?? []).some((r: any) => r.kind === 'to' && !r.responded_at);
