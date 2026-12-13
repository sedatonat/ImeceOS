import { fail } from '@/lib/fail';
import { tx } from './tx';

/** The unit comes from the material code. If the code has a unit, the line is kept in that unit:
 *  same unit → as is; if a conversion is defined the quantity is converted (the entered value is returned as a trace);
 *  without a conversion it is not saved — a line "entered in m², priced in m³" breaks unit price analysis. */
export async function unitFromCode(supabase: any, stockCode: string | null, unit: string | null, qty: number | null) {
  const u = (unit ?? '').toUpperCase() || null;
  if (!stockCode) return { unit: u ?? 'EA', qty, entered_unit: null as string | null, entered_qty: null as number | null };
  const { data: s } = await supabase.from('stock_codes').select('unit, status').eq('code', stockCode).maybeSingle();
  if (!s) fail(tx('Stock code not found: {code}', { code: stockCode }));
  if (s.status === 'closed') fail(tx('Stock code is closed and cannot be selected: {code}', { code: stockCode }));
  if (!s.unit || !u || u === s.unit) return { unit: s.unit ?? u ?? 'EA', qty, entered_unit: null, entered_qty: null };
  const { data: cv } = await supabase.from('unit_conversions').select('factor').eq('from_unit', u).eq('to_unit', s.unit).maybeSingle();
  if (!cv) fail(tx('The unit comes from the stock code: the unit of {code} is {unit}. No conversion is defined for {from} — enter the quantity in {unit}, or add {from}→{unit} on Master data → Unit conversions (/app/master-data?t=donusum).', { code: stockCode, unit: s.unit, from: u }));
  return { unit: s.unit, qty: qty == null ? null : Math.round(qty * Number(cv.factor) * 10000) / 10000, entered_unit: u, entered_qty: qty };
}
