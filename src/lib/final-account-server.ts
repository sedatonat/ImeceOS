// Reads the subcontracts with their final accounts (0166).
import type { SupabaseClient } from '@supabase/supabase-js';
import { asFinal, asPoint, asRow, type Bills, type Final, type Point, type SubRow } from './final-account';

export async function loadFinals(s: SupabaseClient, po?: string) {
  const own = <T extends { eq: (k: string, v: string) => T }>(q: T) => (po ? q.eq('po_id', po) : q);
  const [{ data: rows }, { data: finals }] = await Promise.all([s.rpc('fin_final_list', po ? { p_po: po } : {}), own(s.from('fin_finals').select('*') as any).order('opened_on').order('id').limit(1000)]);
  const list = ((rows ?? []) as any[]).map(asRow) as SubRow[], by = new Map(((finals ?? []) as any[]).map((f) => [f.po_id as string, asFinal(f)])), ids = [...by.values()].map((f) => f.id), bills = [...by.values()].flatMap((f) => [f.bill_id, f.release_id]).filter((x): x is string => !!x);
  const [{ data: pts }, { data: marks }, { data: bl }] = await Promise.all([
    ids.length ? s.from('fin_final_points').select('*').in('final_id', ids).order('created_at').order('id').limit(1000) : Promise.resolve({ data: [] as any[] }),
    ids.length ? s.from('fin_final_marks').select('final_id, key, done_on, note, done_by').in('final_id', ids).order('final_id').order('key').limit(1000) : Promise.resolve({ data: [] as any[] }),
    bills.length ? s.from('hakedis').select('id, period_no, status, price_escalation').in('id', bills).order('id') : Promise.resolve({ data: [] as any[] })]);
  const points = ((pts ?? []) as any[]).map(asPoint) as Point[];
  return { list, final: (id: string): Final | null => by.get(id) ?? null, points: (f?: Final | null) => (f ? points.filter((p) => p.final_id === f.id) : []), marks: (f?: Final | null) => (f ? ((marks ?? []) as { final_id: string; key: string; done_on: string; note: string | null; done_by: string | null }[]).filter((m) => m.final_id === f.id) : []),
    bills: new Map(((bl ?? []) as any[]).map((b) => [b.id as string, { period_no: b.period_no as number, status: b.status as string, extra: Number(b.price_escalation ?? 0) }])) as Bills };
}
