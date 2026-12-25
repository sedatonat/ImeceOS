import type { SupabaseClient } from '@supabase/supabase-js';

type Row = Record<string, any>;

/** The sources of the KPI engine that `kpi_source` (0160) gives whole: all projects at once, only the columns that count. */
export const KPI_SOURCES = ['v_po', 'po', 'invoices', 'mr', 'mr_lines', 'rfq_vendors_r', 'po_approvals', 'mr_approvals', 'v_match', 'po_lines_r', 'po_change_log', 'v_vendor_perf_lines', 'hakedis', 'v_hakedis_lines', 'ncr', 'qc_findings', 'proc_schedule'];

/** A client for the KPI engine that reads each source once and answers from memory. Fourteen projects ask the same questions, only the project differs:
 *  asked one by one that was some 250 readings for one page. A source that cannot be read stops the calculation: a KPI counted from half the records would look like a result. */
export function kpiStore(s: SupabaseClient): SupabaseClient {
  const got = new Map<string, Promise<Row[]>>();
  const load = (t: string) => {
    if (!got.has(t)) got.set(t, Promise.resolve(s.rpc('kpi_source', { p_source: t })).then(({ data, error }) => { if (error) throw new Error(error.message); return (data ?? []) as Row[]; }));
    return got.get(t)!;
  };
  const ask = (t: string) => {
    const keep: ((r: Row) => boolean)[] = [];
    const q: any = {
      select: () => q,
      limit: () => q, // the engine's limits only lift the usual 1,000 rows
      eq: (c: string, v: any) => (keep.push((r) => r[c] === v), q),
      gt: (c: string, v: any) => (keep.push((r) => r[c] !== null && Number(r[c]) > v), q),
      in: (c: string, v: any[]) => { const set = new Set(v); keep.push((r) => set.has(r[c])); return q; },
      not: (c: string, op: string, v: any) => { if (op !== 'is' || v !== null) throw new Error(`kpiStore: not.${op} is not known`); keep.push((r) => r[c] !== null); return q; },
      then: (done: any, failed: any) => load(t).then((rows) => ({ data: rows.filter((r) => keep.every((k) => k(r))), error: null })).then(done, failed),
    };
    return q;
  };
  return { from: (t: string) => (KPI_SOURCES.includes(t) ? ask(t) : s.from(t)) } as unknown as SupabaseClient;
}
