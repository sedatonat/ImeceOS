import type { SupabaseClient } from '@supabase/supabase-js';
import { tx, L, uiLocale } from './tx';
import { LC } from './tx-labels';
import { fmtDay, fmtMoney } from './format';
import { addDays } from './claims';
import { parseNumber, plainNumber } from './number';
import { low, readDay } from './paste';

export type Col = {
  key: string; label: string;
  type?: 'text' | 'num' | 'date' | 'select' | 'bool';
  options?: [string, string][];       // select: [value, label]
  href?: string;                      // '/app/requisitions/{id}' — {field} is replaced with the record field
  hidden?: boolean; width?: number; digits?: number;
  money?: boolean;                    // an amount or a price: no decimals or at least two, never one
  plain?: boolean;                    // a number that is a name, such as a year or a reserve number: 2026, never 2.026
};
export type GridDef = {
  key: string; title: string; source: string; columns: Col[];
  defaultSort?: string; defaultDir?: 'asc' | 'desc'; base?: Record<string, string>; scope?: string;
  first?: string[];                   // the columns drawn until the reader picks others; without it all of them
  extra?: (q: any, sp: Params) => any; // fixed rules of a screen (tabs, switches)
};
export type Params = Record<string, string | undefined>;
/**
 * The columns a list draws. `picked` is what this browser remembers: the keys that were taken away, joined by dots,
 * '-' when nothing was, undefined before the first choice. A column that filters or sorts the list is always drawn,
 * or nobody would see why rows are missing.
 */
export function gridColumns(def: GridDef, picked?: string, sp: Params = {}) {
  const all = def.columns.filter((c) => !c.hidden), away = picked ? new Set(picked.split('.')) : null;
  const cols = all.filter((c) => (away ? !away.has(c.key) : def.first?.includes(c.key) ?? true) || !!sp['f_' + c.key] || sp.s === c.key);
  return { all, cols: cols.length ? cols : all };
}
export const OPS = LC<[string, string][]>([['cs', 'contains'], ['eq', 'equals'], ['ne', 'not equal to'], ['gt', 'greater than'], ['lt', 'less than'], ['bw', 'starts with'], ['nu', 'is empty'], ['nn', 'is not empty']]);

/** Grid rules: text "contains", number and date "greater than", numeric id equals, select equals; advanced search AND/OR. */
export function applyGrid(q: any, def: GridDef, sp: Params) {
  // Quick search (toolbar): every word has to stand in some text column, in any order ("20005 pump" finds the pump of that job).
  const txt = def.columns.filter((c) => !c.type || c.type === 'text');
  if (txt.length) for (const w of (sp.q ?? '').replace(/[,()*]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 6)) q = q.or(txt.map((c) => `${c.key}.ilike.*${w}*`).join(','));
  for (const c of def.columns) {
    const v = sp['f_' + c.key];
    if (!v) continue;
    if (c.type === 'num') { const n = parseNumber(v); q = Number.isNaN(n) ? q.or(nothing(c.key)) : q.gte(c.key, n); }
    else if (c.type === 'date') q = q.gte(c.key, v);
    else if (c.type === 'select' || c.type === 'bool') q = q.eq(c.key, v);
    else q = q.ilike(c.key, `%${v}%`);
  }
  const rules = parseRules(sp.adv);
  if (rules.length) {
    const expr = rules.map((r) => ruleExpr(r, def.columns.find((c) => c.key === r.c))).filter(Boolean) as string[];
    if (sp.advop === 'or') q = expr.length ? q.or(expr.join(',')) : q;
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
/** Matches no row, whatever the type of the column. */
const nothing = (key: string) => `and(${key}.is.null,${key}.not.is.null)`;
/** One line of the advanced search. Numbers, days and list values are typed as they are shown; for them "contains" means "equals". A line without a value is left out, a value that cannot be read finds nothing. */
export function ruleExpr(r: Rule, c?: Col): string | null {
  if (r.o === 'nu') return `${r.c}.is.null`;
  if (r.o === 'nn') return `${r.c}.not.is.null`;
  const typed = (r.v ?? '').trim();
  if (!typed) return null;
  const o = r.o === 'cs' || r.o === 'bw' ? 'eq' : r.o;
  if (c?.type === 'num') { const n = parseNumber(typed); return n === null || Number.isNaN(n) ? nothing(r.c) : `${r.c}.${o === 'ne' ? 'neq' : o}.${plainNumber(n)}`; }
  if (c?.type === 'date') {
    const day = readDay(typed), next = day && addDays(day, 1);   // the column can also hold the time of the day
    return !day ? nothing(r.c) : o === 'eq' ? `and(${r.c}.gte.${day},${r.c}.lt.${next})` : o === 'ne' ? `or(${r.c}.lt.${day},${r.c}.gte.${next})` : o === 'gt' ? `${r.c}.gte.${next}` : `${r.c}.lt.${day}`;
  }
  if (c?.type === 'bool' || (c?.type === 'select' && c.options?.length)) {
    const list: [string, string][] = c.type === 'bool' ? [['true', tx('Yes')], ['false', tx('No')]] : c.options ?? [], want = low(typed);
    const hits = list.filter(([k, l]) => [k, l].some((x) => low(x).some((y) => want.some((w) => (r.o === 'cs' ? y.includes(w) : r.o === 'bw' ? y.startsWith(w) : y === w))))).map(([k]) => k);
    if (!hits.length) return r.o === 'ne' ? `${r.c}.not.is.null` : nothing(r.c);
    return `${r.c}.${r.o === 'ne' ? 'not.in' : 'in'}.(${hits.map((k) => `"${k}"`).join(',')})`;
  }
  const v = esc(typed);
  switch (r.o) {
    case 'cs': return `${r.c}.ilike.*${v}*`;
    case 'bw': return `${r.c}.ilike.${v}*`;
    case 'eq': return `${r.c}.eq.${v}`;
    case 'ne': return `${r.c}.neq.${v}`;
    case 'gt': return `${r.c}.gt.${v}`;
    case 'lt': return `${r.c}.lt.${v}`;
  }
  return null;
}

/** Without any other filter one read gives the numbers of all tabs, and the total of the list. */
export function countsInOne(def: GridDef, sp: Params, key: string) {
  return !def.extra && !Object.keys(def.base ?? {}).length && !sp.q && !sp.adv && !def.columns.some((c) => c.key !== key && sp['f_' + c.key]);
}

/** Counts for the status tabs: all other filters apply, only the status filter is left out. */
export async function gridCounts(supabase: SupabaseClient, def: GridDef, sp: Params, key: string, values: string[]) {
  const base = Object.fromEntries(Object.entries(sp).filter(([k]) => k !== 'f_' + key));
  if (countsInOne(def, sp, key)) {
    const { data, error } = await supabase.rpc('grid_status_counts', { p_source: def.source, p_key: key });
    if (!error && Array.isArray(data)) {
      const n = new Map((data as { status: string | null; n: number }[]).map((r) => [r.status, Number(r.n)]));
      return { all: [...n.values()].reduce((a, b) => a + b, 0), by: Object.fromEntries(values.map((v) => [v, n.get(v) ?? 0])) as Record<string, number> };
    }
  }
  const one = async (v?: string) => {
    let q: any = supabase.from(def.source).select('id', { count: 'exact', head: true });
    q = applyGrid(q, def, v ? { ...base, ['f_' + key]: v } : base);
    const { count } = await q;
    return count ?? 0;
  };
  const [all, ...each] = await Promise.all([one(), ...values.map((v) => one(v))]);
  return { all, by: Object.fromEntries(values.map((v, i) => [v, each[i]])) as Record<string, number> };
}

// The server answers at most 1000 rows per request: an export reads page after page.
const BATCH = 1000, EXPORT_MAX = 100000;

export async function runGrid(supabase: SupabaseClient, def: GridDef, sp: Params, all = false, counted = true) {
  const size = all ? BATCH : Math.min(Number(sp.n ?? 50) || 50, 500);
  const page = all ? 1 : Math.max(Number(sp.p ?? 1) || 1, 1);
  // The id as second sort key keeps the order stable from one page to the next.
  const read = (from: number) => applyGrid(supabase.from(def.source).select('*', counted ? { count: 'exact' } : undefined), def, sp).order('id').range(from, from + size - 1);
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
  if (c.plain) return String(v);
  if (c.type === 'num') return c.money ? fmtMoney(v, c.digits ?? 2) : Number(v).toLocaleString(uiLocale(), { maximumFractionDigits: c.digits ?? 2 });
  if (c.type === 'date') return fmtDay(v);
  if (c.type === 'bool') return v ? tx('Yes') : tx('No');
  if (c.type === 'select') return c.options?.find(([k]) => k === String(v))?.[1] ?? String(v);
  return String(v);
}
