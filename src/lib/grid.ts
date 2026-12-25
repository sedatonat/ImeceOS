import type { SupabaseClient } from '@supabase/supabase-js';
import { tx, L, uiLocale } from './tx';
import { LC } from './tx-labels';
import { fmtDay } from './format';

export type Col = {
  key: string; label: string;
  type?: 'text' | 'num' | 'date' | 'select' | 'bool';
  options?: [string, string][];       // select: [value, label]
  href?: string;                      // '/app/requisitions/{id}' — {field} is replaced with the record field
  hidden?: boolean; width?: number; digits?: number;
};
export type GridDef = {
  key: string; title: string; source: string; columns: Col[];
  defaultSort?: string; defaultDir?: 'asc' | 'desc'; base?: Record<string, string>; scope?: string;
  extra?: (q: any, sp: Params) => any; // fixed rules of a screen (tabs, switches)
};
export type Params = Record<string, string | undefined>;
export const OPS = LC<[string, string][]>([['cs', 'contains'], ['eq', 'equals'], ['ne', 'not equal to'], ['gt', 'greater than'], ['lt', 'less than'], ['bw', 'starts with'], ['nu', 'is empty'], ['nn', 'is not empty']]);

/** Grid rules: text "contains", number and date "greater than", numeric id equals, select equals; advanced search AND/OR. */
export function applyGrid(q: any, def: GridDef, sp: Params) {
  // Quick search (toolbar): "contains" over text columns, joined with OR.
  if (sp.q?.trim()) {
    const t = sp.q.trim().replace(/[,()*]/g, ' ');
    const txt = def.columns.filter((c) => !c.type || c.type === 'text').map((c) => `${c.key}.ilike.*${t}*`);
    if (txt.length) q = q.or(txt.join(','));
  }
  for (const c of def.columns) {
    const v = sp['f_' + c.key];
    if (!v) continue;
    if (c.type === 'num') q = q.gte(c.key, Number(v.replace(',', '.')));
    else if (c.type === 'date') q = q.gte(c.key, v);
    else if (c.type === 'select' || c.type === 'bool') q = q.eq(c.key, v);
    else q = q.ilike(c.key, `%${v}%`);
  }
  const rules = parseRules(sp.adv);
  if (rules.length) {
    const expr = rules.map((r) => ruleExpr(r)).filter(Boolean) as string[];
    if (sp.advop === 'or') q = q.or(expr.join(','));
    else for (const e of expr) q = q.or(e);
  }
  for (const [k, v] of Object.entries(def.base ?? {})) q = q.eq(k, v);
  if (def.extra) q = def.extra(q, sp);
  const sort = sp.s && def.columns.some((c) => c.key === sp.s) ? sp.s : def.defaultSort ?? def.columns[0].key;
  const dir = sp.d ? sp.d === 'asc' : def.defaultDir === 'asc';
  return q.order(sort, { ascending: dir, nullsFirst: false });
}

export type Rule = { c: string; o: string; v: string };
export function parseRules(adv?: string): Rule[] {
  if (!adv) return [];
  try { return (JSON.parse(Buffer.from(adv, 'base64url').toString('utf8')) as Rule[]).filter((r) => r.c && r.o); } catch { return []; }
}
const esc = (v: string) => v.replace(/[,()]/g, ' ');
function ruleExpr(r: Rule) {
  const v = esc(r.v ?? '');
  switch (r.o) {
    case 'cs': return `${r.c}.ilike.*${v}*`;
    case 'bw': return `${r.c}.ilike.${v}*`;
    case 'eq': return `${r.c}.eq.${v}`;
    case 'ne': return `${r.c}.neq.${v}`;
    case 'gt': return `${r.c}.gt.${v}`;
    case 'lt': return `${r.c}.lt.${v}`;
    case 'nu': return `${r.c}.is.null`;
    case 'nn': return `${r.c}.not.is.null`;
  }
  return null;
}

/** Counts for the status tabs: all other filters apply, only the status filter is left out. */
export async function gridCounts(supabase: SupabaseClient, def: GridDef, sp: Params, key: string, values: string[]) {
  const base = Object.fromEntries(Object.entries(sp).filter(([k]) => k !== 'f_' + key));
  const one = async (v?: string) => {
    let q: any = supabase.from(def.source).select('*', { count: 'exact', head: true });
    q = applyGrid(q, def, v ? { ...base, ['f_' + key]: v } : base);
    const { count } = await q;
    return count ?? 0;
  };
  const [all, ...each] = await Promise.all([one(), ...values.map((v) => one(v))]);
  return { all, by: Object.fromEntries(values.map((v, i) => [v, each[i]])) as Record<string, number> };
}

// The server answers at most 1000 rows per request: an export reads page after page.
const BATCH = 1000, EXPORT_MAX = 100000;

export async function runGrid(supabase: SupabaseClient, def: GridDef, sp: Params, all = false) {
  const size = all ? BATCH : Math.min(Number(sp.n ?? 50) || 50, 500);
  const page = all ? 1 : Math.max(Number(sp.p ?? 1) || 1, 1);
  // The id as second sort key keeps the order stable from one page to the next.
  const read = (from: number) => applyGrid(supabase.from(def.source).select('*', { count: 'exact' }), def, sp).order('id').range(from, from + size - 1);
  const { data, count, error } = await read((page - 1) * size);
  const rows = (data ?? []) as any[];
  let failed = error?.message as string | undefined;
  if (all && !failed) {
    while (rows.length < Math.min(count ?? 0, EXPORT_MAX)) {
      const next = await read(rows.length);
      if (next.error) { failed = next.error.message; break; }
      if (!next.data?.length) break;
      rows.push(...(next.data as any[]));
    }
  }
  return { rows, total: count ?? 0, page, size, error: failed };
}

export function cellText(c: Col, v: any) {
  if (v === null || v === undefined || v === '') return '';
  if (c.type === 'num') return Number(v).toLocaleString(uiLocale(), { maximumFractionDigits: c.digits ?? 2 });
  if (c.type === 'date') return fmtDay(v);
  if (c.type === 'bool') return v ? tx('Yes') : tx('No');
  if (c.type === 'select') return c.options?.find(([k]) => k === String(v))?.[1] ?? String(v);
  return String(v);
}
