import type { SupabaseClient } from '@supabase/supabase-js';
import { canAct, roleLabel } from './approval';

export type Mine = { kind: 'mr' | 'po' | 'receipt'; id: string; number: string; title: string; role: string; since: string | null; amount?: number | null; currency?: string | null; href: string };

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
