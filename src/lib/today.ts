import type { SupabaseClient } from '@supabase/supabase-js';
import { canAct, roleLabel } from './approval';

export type Mine = { kind: 'mr' | 'po' | 'receipt' | 'leave' | 'expense'; id: string; number: string; title: string; role: string; since: string | null; amount?: number | null; currency?: string | null; href: string };

/** Sırası bu kullanıcıda olan onaylar: her belgenin ilk bekleyen adımı, rolü ya da vekâleti tutuyorsa. */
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
  for (const d of (mr ?? []) as any[]) await add(d.mr_approvals, { kind: 'mr', id: d.id, number: d.number, title: d.title, since: d.created_at, href: `/app/talepler/${d.id}` });
  for (const d of (po ?? []) as any[]) {
    // Görev ayrılığı: kendi açtığı sipariş listede çıkmaz.
    if (!isAdmin && (d.created_by === userId || d.originator === userId)) continue;
    await add(d.po_approvals, { kind: 'po', id: d.id, number: d.number, title: d.title, since: d.created_at, currency: d.currency, href: `/app/siparisler/${d.id}` });
  }
  for (const d of (gr ?? []) as any[]) await add(d.stock_doc_approvals, { kind: 'receipt', id: d.id, number: d.number, title: 'Malzeme kabulü', since: d.doc_date, href: `/app/ambar/${d.id}` });

  const orders = out.filter((x) => x.kind === 'po').map((x) => x.id);
  if (orders.length) {
    const { data } = await s.from('v_po').select('id, gross_total').in('id', orders);
    for (const x of out) if (x.kind === 'po') x.amount = data?.find((t) => t.id === x.id)?.gross_total ?? null;
  }
  return out;
}

/** Bu kullanıcıya atanmış, termini geçmiş görevler. */
export async function myLateTasks(s: SupabaseClient, userId: string) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const { data } = await s.from('tm_items').select('key, title, due_date').eq('assignee_id', userId).is('resolved_at', null).lt('due_date', today).order('due_date').limit(50);
  return (data ?? []) as { key: string; title: string; due_date: string }[];
}

const REC: Record<string, (id: string) => string> = {
  po: (id) => `/app/siparisler/${id}`, mr: (id) => `/app/talepler/${id}`,
  vendor: (id) => `/app/tedarikciler/${id}`, tender: (id) => `/app/maliyet/firsatlar?id=${id}`,
};

/** Günü gelmiş ya da geçmiş kendi hatırlatmaları. */
export async function myReminders(s: SupabaseClient, userId: string) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const { data } = await s.from('core_reminders').select('id, title, due_date, record_type, record_id').eq('assignee', userId).is('done_at', null).lte('due_date', today).order('due_date').limit(50);
  return (data ?? []).map((r: any) => ({ id: r.id as string, title: r.title as string, due_date: r.due_date as string, href: REC[r.record_type](r.record_id) }));
}

/** Onay yetkisi olana, başkalarının bekleyen masraf talepleri (sayı). */
export async function expensesToDecide(s: SupabaseClient, userId: string) {
  const { data: org } = await s.rpc('current_org');
  const { data: may } = await s.rpc('has_perm', { p_org: org, p_key: 'maliyet.expenses.decide' });
  if (!may) return 0;
  const { count } = await s.from('exp_claims').select('id', { count: 'exact', head: true }).eq('status', 'pending').neq('requested_by', userId);
  return count ?? 0;
}

/** İnsan kaynakları yetkisi olana, süresi dolan ya da 30 gün içinde dolacak personel belgeleri (sayı). */
export async function expiringCertificates(s: SupabaseClient) {
  const { data: org } = await s.rpc('current_org');
  const { data: may } = await s.rpc('has_perm', { p_org: org, p_key: 'hr.employees.view' });
  if (!may) return 0;
  const soon = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const { count } = await s.from('hr_certificates').select('id', { count: 'exact', head: true }).lte('expires_on', soon);
  return count ?? 0;
}

/** İzin onayı yetkisi olana, başkalarının bekleyen izin talepleri ("Onayınızı bekliyor" satırları). Kendi izni listelenmez. */
export async function myLeavesToDecide(s: SupabaseClient, userId: string): Promise<Mine[]> {
  const { data: org } = await s.rpc('current_org');
  const { data: may } = await s.rpc('has_perm', { p_org: org, p_key: 'hr.leaves.decide' });
  if (!may) return [];
  const { data } = await s.from('hr_leaves').select('id, kind, start_date, end_date, days, created_at, hr_employees(first_name, last_name, user_id)').eq('status', 'pending').order('created_at').limit(100);
  const KIND: Record<string, string> = { annual: 'yıllık', sick: 'hastalık', unpaid: 'ücretsiz', excuse: 'mazeret', other: 'diğer' };
  const d = (x: string) => x.split('-').reverse().join('.');
  return ((data ?? []) as any[]).filter((l) => l.hr_employees?.user_id !== userId).map((l) => ({
    kind: 'leave' as const, id: l.id, number: `${l.hr_employees?.first_name ?? ''} ${l.hr_employees?.last_name ?? ''}`.trim() || 'İzin',
    title: `${KIND[l.kind] ?? l.kind} izin · ${d(l.start_date)} – ${d(l.end_date)} · ${String(l.days).replace('.', ',')} iş günü`,
    role: 'İzin onayı', since: l.created_at, href: '/app/ik?durum=pending',
  }));
}

/** Masraf onayı yetkisi olana, başkalarının bekleyen masraf talepleri ("Onayınızı bekliyor" satırları). */
export async function myExpensesToDecide(s: SupabaseClient, userId: string): Promise<Mine[]> {
  const { data: org } = await s.rpc('current_org');
  const { data: may } = await s.rpc('has_perm', { p_org: org, p_key: 'maliyet.expenses.decide' });
  if (!may) return [];
  const { data } = await s.from('exp_claims').select('id, description, amount, currency, created_at, requested_by').eq('status', 'pending').neq('requested_by', userId).order('created_at').limit(100);
  const ids = Array.from(new Set((data ?? []).map((x: any) => x.requested_by)));
  const { data: ppl } = ids.length ? await s.from('profiles').select('id, first_name, last_name, email').in('id', ids) : { data: [] as any[] };
  const name = (id: string) => { const p = (ppl ?? []).find((x: any) => x.id === id); return p ? [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email : 'Masraf'; };
  return ((data ?? []) as any[]).map((x) => ({
    kind: 'expense' as const, id: x.id, number: name(x.requested_by), title: x.description, role: 'Masraf onayı', since: x.created_at,
    amount: Number(x.amount), currency: x.currency, href: '/app/maliyet/masraflar',
  }));
}
