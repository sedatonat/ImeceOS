// Reads what several sites want at the same time, with the offers they already have (0167).
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import { fxTo } from './finance';
import { bestOffer, together, type Apart, type Offer, type Site, type Skip, type Want, type WLine } from './together';

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
export async function loadTogether(s: SupabaseClient) {
  const [{ data: raw }, { data: places }, fx, { data: skipped }] = await Promise.all([fetchAll<any>(() => s.rpc('rfq_together'), 'line_id'), s.from('projects').select('id, job_no, name, country').order('job_no').limit(500), fxTo(s, 'TRY'), s.from('rfq_skips').select('stock_code, why, until, created_by').order('stock_code').limit(1000)]);
  const wants = ((raw ?? []) as any[]).map((r) => ({ ...r, qty: Number(r.qty), guess: n(r.guess) })) as Want[], sites = new Map(((places ?? []) as any[]).map((p) => [p.id as string, p as Site]));
  // Only the lines of materials that more than one site wants need their offers
  const many = new Map<string, Set<string>>();
  for (const w of wants) many.set(w.code, (many.get(w.code) ?? new Set()).add(w.project_id));
  const list = wants.filter((w) => many.get(w.code)!.size > 1), asked = list.map((w) => w.rfq_line_id).filter((x): x is string => !!x), offers = new Map<string, (Offer & { round: number })[]>();
  if (asked.length) {
    const { data } = await s.from('rfq_quotes').select('id, rfq_line_id, vendor_id, unit_price, currency, round, vendors(name)').in('rfq_line_id', asked).order('id');
    for (const o of (data ?? []) as any[]) offers.set(o.rfq_line_id, [...(offers.get(o.rfq_line_id) ?? []), { line: o.rfq_line_id, vendor_id: o.vendor_id, vendor: o.vendors?.name ?? '—', price: Number(o.unit_price ?? 0), currency: o.currency ?? 'TRY', round: Number(o.round ?? 1) }]);
  }
  const rate = (c: string) => fx.rate(c) || 0;
  const lines: WLine[] = list.map((w) => { const b = bestOffer(offers.get(w.rfq_line_id ?? '') ?? [], rate), p = sites.get(w.project_id); return { ...w, country: p?.country ?? null, job: p?.job_no ?? '—', best: b.best, offers: b.n }; });
  return { groups: together(lines, rate), site: (id: string) => sites.get(id) ?? null, skips: new Map(((skipped ?? []) as Skip[]).map((k) => [k.stock_code, k])), rate };
}
export type Paid = { code: string; project_id: string; po_id: string; po: string; vendor: string | null; on_day: string; qty: number; price: number | null; currency: string; unit: string | null };
export async function loadLastPaid(s: SupabaseClient, code: string): Promise<Paid[]> {
  const { data } = await s.rpc('rfq_last_paid', { p_codes: [code] });
  return ((data ?? []) as any[]).map((r) => ({ ...r, qty: Number(r.qty), price: n(r.price) }));
}
export async function loadApart(s: SupabaseClient, days = 180): Promise<Apart[]> {
  const { data } = await fetchAll<any>(() => s.rpc('rfq_apart', { p_days: days }), null);
  return ((data ?? []) as any[]).map((r) => ({ ...r, qty: Number(r.qty), spent: Number(r.spent), low: Number(r.low), high: Number(r.high), lost: Number(r.lost) }));
}
