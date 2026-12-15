import type { SupabaseClient } from '@supabase/supabase-js';
import { canAct, roleLabel } from './approval';
import { tx, uiLocale } from './tx';
import { stepLabel } from './overage';

export type Mine = { kind: 'mr' | 'po' | 'overage' | 'receipt' | 'leave' | 'expense'; id: string; number: string; title: string; role: string; since: string | null; amount?: number | null; currency?: string | null; href: string };

/** Approvals waiting on this user: the first pending step of each document, if the role or delegation matches. */
export async function myApprovals(s: SupabaseClient, userId: string, isAdmin: boolean): Promise<Mine[]> {
  const [{ data: mr }, { data: po }, { data: gr }] = await Promise.all([
    s.from('mr').select('id, number, title, created_at, mr_approvals(step, role_name, decision)').eq('status', 'waiting').order('created_at').limit(200),
    s.from('po').select('id, number, title, created_at, created_by, originator, currency, po_approvals(step, role_name, decision)').eq('status', 'waiting').order('created_at').limit(200),
    s.from('stock_docs').select('id, number, doc_date, stock_doc_approvals(step, role_name, decision)').eq('doc_type', 'receipt').eq('status', 'waiting').order('doc_date').limit(200),
  ]);
  const roles = new Map<string, Promise<boolean>>();
  const may = (role: string) => {
    if (!roles.has(role)) roles.set(role, canAct(s, userId, isAdmin, role).then((x) => x.ok));
    return roles.get(role)!;
  };
  const next = (steps: any[] | null) => [...(steps ?? [])].sort((a, b) => a.step - b.step).find((x) => x.decision === 'waiting' || x.decision === 'suspended');
  const out: Mine[] = [];
  const add = async (steps: any[] | null, row: Omit<Mine, 'role'>) => {
    const n = next(steps);
    if (n && (await may(n.role_name))) out.push({ ...row, role: roleLabel(n.role_name) });
  };
  for (const d of (mr ?? []) as any[]) await add(d.mr_approvals, { kind: 'mr', id: d.id, number: d.number, title: d.title, since: d.created_at, href: `/app/requisitions/${d.id}` });
  for (const d of (po ?? []) as any[]) {
    // Segregation of duties: orders you opened yourself are not listed.
    if (!isAdmin && (d.created_by === userId || d.originator === userId)) continue;
    await add(d.po_approvals, { kind: 'po', id: d.id, number: d.number, title: d.title, since: d.created_at, currency: d.currency, href: `/app/orders/${d.id}` });
  }
  for (const d of (gr ?? []) as any[]) await add(d.stock_doc_approvals, { kind: 'receipt', id: d.id, number: d.number, title: tx('Material receipt'), since: d.doc_date, href: `/app/warehouse/${d.id}` });

  const { data: over } = await s.rpc('po_overage_pending');
  for (const d of (over ?? []) as any[]) out.push({ kind: 'overage', id: d.step_id, number: d.number, title: `${d.title} · +${Number(d.max_pct).toLocaleString(uiLocale(), { maximumFractionDigits: 2 })}%`, role: stepLabel(d.kind, d.role_name), since: d.since, href: `/app/orders/${d.po_id}` });

  const orders = out.filter((x) => x.kind === 'po').map((x) => x.id);
  if (orders.length) {
    const { data } = await s.from('v_po').select('id, gross_total').in('id', orders);
    for (const x of out) if (x.kind === 'po') x.amount = data?.find((t) => t.id === x.id)?.gross_total ?? null;
  }
  return out;
}

/** Overdue tasks assigned to this user. */
export async function myLateTasks(s: SupabaseClient, userId: string) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const { data } = await s.from('tm_items').select('key, title, due_date').eq('assignee_id', userId).is('resolved_at', null).lt('due_date', today).order('due_date').limit(50);
  return (data ?? []) as { key: string; title: string; due_date: string }[];
}

const REC: Record<string, (id: string) => string> = {
  po: (id) => `/app/orders/${id}`, mr: (id) => `/app/requisitions/${id}`,
  vendor: (id) => `/app/vendors/${id}`, tender: (id) => `/app/cost/opportunities?id=${id}`,
};

/** Own reminders that are due or past due. */
export async function myReminders(s: SupabaseClient, userId: string) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const { data } = await s.from('core_reminders').select('id, title, due_date, record_type, record_id').eq('assignee', userId).is('done_at', null).lte('due_date', today).order('due_date').limit(50);
  return (data ?? []).map((r: any) => ({ id: r.id as string, title: r.title as string, due_date: r.due_date as string, href: REC[r.record_type](r.record_id) }));
}

/** For approvers: number of pending expense claims of others. */
export async function expensesToDecide(s: SupabaseClient, userId: string) {
  const { data: org } = await s.rpc('current_org');
  const { data: may } = await s.rpc('has_perm', { p_org: org, p_key: 'maliyet.expenses.decide' });
  if (!may) return 0;
  const { count } = await s.from('exp_claims').select('id', { count: 'exact', head: true }).eq('status', 'pending').neq('requested_by', userId);
  return count ?? 0;
}

/** For HR: number of staff certificates expired or expiring within 30 days. */
export async function expiringCertificates(s: SupabaseClient) {
  const { data: org } = await s.rpc('current_org');
  const { data: may } = await s.rpc('has_perm', { p_org: org, p_key: 'hr.employees.view' });
  if (!may) return 0;
  const soon = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const { count } = await s.from('hr_certificates').select('id', { count: 'exact', head: true }).lte('expires_on', soon);
  return count ?? 0;
}

/** For leave approvers: pending leave requests of others ("waiting for your approval" rows). Own leave is not listed. */
export async function myLeavesToDecide(s: SupabaseClient, userId: string): Promise<Mine[]> {
  const { data: org } = await s.rpc('current_org');
  const { data: may } = await s.rpc('has_perm', { p_org: org, p_key: 'hr.leaves.decide' });
  if (!may) return [];
  const { data } = await s.from('hr_leaves').select('id, kind, start_date, end_date, days, created_at, hr_employees(first_name, last_name, user_id)').eq('status', 'pending').order('created_at').limit(100);
  const KIND: Record<string, string> = { annual: tx('annual leave'), sick: tx('sick leave'), unpaid: tx('unpaid leave'), excuse: tx('excused leave'), other: tx('other leave') };
  const d = (x: string) => x.split('-').reverse().join('.');
  return ((data ?? []) as any[]).filter((l) => l.hr_employees?.user_id !== userId).map((l) => ({
    kind: 'leave' as const, id: l.id, number: `${l.hr_employees?.first_name ?? ''} ${l.hr_employees?.last_name ?? ''}`.trim() || tx('Leave'),
    title: `${KIND[l.kind] ?? tx('{kind} leave', { kind: l.kind })} · ${d(l.start_date)} – ${d(l.end_date)} · ${tx('{n} working days', { n: Number(l.days).toLocaleString(uiLocale()) })}`,
    role: tx('Leave approval'), since: l.created_at, href: '/app/hr?durum=pending',
  }));
}

/** For expense approvers: pending expense claims of others ("waiting for your approval" rows). */
export async function myExpensesToDecide(s: SupabaseClient, userId: string): Promise<Mine[]> {
  const { data: org } = await s.rpc('current_org');
  const { data: may } = await s.rpc('has_perm', { p_org: org, p_key: 'maliyet.expenses.decide' });
  if (!may) return [];
  const { data } = await s.from('exp_claims').select('id, description, amount, currency, created_at, requested_by').eq('status', 'pending').neq('requested_by', userId).order('created_at').limit(100);
  const ids = Array.from(new Set((data ?? []).map((x: any) => x.requested_by)));
  const { data: ppl } = ids.length ? await s.from('profiles').select('id, first_name, last_name, email').in('id', ids) : { data: [] as any[] };
  const name = (id: string) => { const p = (ppl ?? []).find((x: any) => x.id === id); return p ? [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email : tx('Expense claim'); };
  return ((data ?? []) as any[]).map((x) => ({
    kind: 'expense' as const, id: x.id, number: name(x.requested_by), title: x.description, role: tx('Expense approval'), since: x.created_at,
    amount: Number(x.amount), currency: x.currency, href: '/app/cost/expenses',
  }));
}
