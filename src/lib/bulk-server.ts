// Reads the records of a bulk update list with the rights of the person who asks.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { BulkTarget } from './bulk';

const PAGE = 1000, AT_ONCE = 150, MOST = 20_000;

/** All records of the list (narrowed to a project), or only the given ones. Fields that live in a linked record are put next to the others. */
export async function bulkRecords(supabase: SupabaseClient, t: BulkTarget, by: { project?: string; ids?: string[] }): Promise<Record<string, any>[]> {
  const out: Record<string, any>[] = [];
  const query = () => {
    let q = supabase.from(t.table).select(t.select).order(t.order);
    if (t.order !== t.key) q = q.order(t.key);
    if (t.table === 'po_lines') q = q.eq('deleted', false).eq('is_closed', false).eq('po.status', 'approved');
    return q;
  };
  const take = (r: { data: any; error: any }) => { if (r.error) throw new Error(r.error.message); out.push(...(r.data as any[])); return (r.data as any[]).length; };
  if (by.ids) {
    const parts = Array.from({ length: Math.ceil(by.ids.length / AT_ONCE) }, (_, i) => by.ids!.slice(i * AT_ONCE, (i + 1) * AT_ONCE));
    for (let i = 0; i < parts.length; i += 6) for (const r of await Promise.all(parts.slice(i, i + 6).map((p) => query().in(t.key, p)))) take(r);
  } else {
    for (let from = 0; from < MOST; from += PAGE) {
      let q = query().range(from, from + PAGE - 1);
      if (by.project && t.project) q = q.eq(t.project, by.project);
      if (take(await q) < PAGE) break;
    }
  }
  if (t.table === 'hr_employees') {
    const no = await regNumbers(supabase, out.map((r) => r.manager_id));
    for (const r of out) r.manager_reg_no = no.get(r.manager_id) ?? null;
  }
  if (t.table === 'po_lines') { for (const r of out) r.number = r.po?.number; if (!by.ids) out.sort((a, b) => String(a.number).localeCompare(String(b.number)) || a.item_no - b.item_no); }
  if (t.table === 'pl_activities') { for (const r of out) r.schedule = r.pl_schedules?.name; if (!by.ids) out.sort((a, b) => String(a.schedule).localeCompare(String(b.schedule)) || a.sort - b.sort); }
  return out;
}

/** Employee id → registration number (or the other way round). */
export async function regNumbers(supabase: SupabaseClient, values: (string | null | undefined)[], from: 'id' | 'reg_no' = 'id'): Promise<Map<string, string>> {
  const list = Array.from(new Set(values.filter(Boolean))) as string[], out = new Map<string, string>();
  for (let i = 0; i < list.length; i += AT_ONCE) {
    const { data, error } = await supabase.from('hr_employees').select('id, reg_no').in(from, list.slice(i, i + AT_ONCE));
    if (error) throw new Error(error.message);
    for (const r of data ?? []) out.set(from === 'id' ? r.id : r.reg_no, from === 'id' ? r.reg_no : r.id);
  }
  return out;
}
