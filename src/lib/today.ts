import type { SupabaseClient } from '@supabase/supabase-js';
import { documentsDue } from './hr-documents';

/** Overdue tasks assigned to this user. */
export async function myLateTasks(s: SupabaseClient, userId: string) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const { data } = await s.from('tm_items').select('key, title, due_date').eq('assignee_id', userId).is('resolved_at', null).lt('due_date', today).order('due_date').limit(50);
  return (data ?? []) as { key: string; title: string; due_date: string }[];
}

const REC: Record<string, (id: string) => string> = {
  po: (id) => `/app/orders/${id}`, mr: (id) => `/app/requisitions/${id}`,
  vendor: (id) => `/app/vendors/${id}`, tender: (id) => `/app/tender/${id}`,
};

/** Own reminders that are due or past due. */
export async function myReminders(s: SupabaseClient, userId: string) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const { data } = await s.from('core_reminders').select('id, title, due_date, record_type, record_id').eq('assignee', userId).is('done_at', null).lte('due_date', today).order('due_date').limit(50);
  return (data ?? []).map((r: any) => ({ id: r.id as string, title: r.title as string, due_date: r.due_date as string, href: REC[r.record_type](r.record_id) }));
}

/** For those who keep the employee cards: number of staff documents that have run out or run out within 30 days. */
export async function expiringCertificates(s: SupabaseClient) {
  const { data: org } = await s.rpc('current_org');
  const { data: may } = await s.rpc('has_perm', { p_org: org, p_key: 'hr.employees.change' });
  return may ? (await documentsDue(s).catch(() => [])).length : 0;
}
