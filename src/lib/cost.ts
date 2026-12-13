import type { SupabaseClient } from '@supabase/supabase-js';

/** Converter to TRY at the latest rates. */
export async function rateFn(supabase: SupabaseClient) {
  const { data } = await supabase.from('exchange_rates').select('currency, rate_try, rate_date').order('rate_date', { ascending: false });
  const m = new Map<string, number>();
  for (const r of data ?? []) if (!m.has(r.currency)) m.set(r.currency, Number(r.rate_try));
  return (c?: string | null) => (!c || c === 'TRY' ? 1 : m.get(c) ?? 0);
}
export const under = (w: string | null | undefined, node: string) => !!w && (w === node || w.startsWith(node + '.'));

/** Progress payment: cumulative amounts, less the previous period, give what is payable this period. */
export function hakedisCalc(lines: { cum_qty: number; prev_qty: number; unit_price: number }[], h: { retention_pct: number; vat_pct: number }, cumExtras: { esc: number; adv: number; oth: number }, prevPayableCum: number) {
  const cumGross = lines.reduce((a, l) => a + Number(l.cum_qty) * Number(l.unit_price), 0);
  const prevGross = lines.reduce((a, l) => a + Number(l.prev_qty) * Number(l.unit_price), 0);
  const retention = (cumGross * Number(h.retention_pct)) / 100;
  const base = cumGross + cumExtras.esc;
  const vat = (base * Number(h.vat_pct)) / 100;
  const payableCum = base + vat - retention - cumExtras.adv - cumExtras.oth;
  return { cumGross, prevGross, periodGross: cumGross - prevGross, retention, vat, payableCum, payable: payableCum - prevPayableCum };
}
