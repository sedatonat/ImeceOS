import { fail } from '@/lib/fail';

/** Birim malzeme kodundan gelir. Kodun birimi varsa satır o birimle tutulur:
 *  aynı birim → olduğu gibi; dönüşüm tanımlıysa miktar çevrilir (girilen değer iz olarak döner);
 *  dönüşüm yoksa kaydedilmez — "m² diye girilip m³ fiyatlanan" satır birim fiyat analizini bozar. */
export async function unitFromCode(supabase: any, stockCode: string | null, unit: string | null, qty: number | null) {
  const u = (unit ?? '').toUpperCase() || null;
  if (!stockCode) return { unit: u ?? 'EA', qty, entered_unit: null as string | null, entered_qty: null as number | null };
  const { data: s } = await supabase.from('stock_codes').select('unit, status').eq('code', stockCode).maybeSingle();
  if (!s) fail(`Stok kodu bulunamadı: ${stockCode}`);
  if (s.status === 'closed') fail(`Stok kodu kapalı, seçilemez: ${stockCode}`);
  if (!s.unit || !u || u === s.unit) return { unit: s.unit ?? u ?? 'EA', qty, entered_unit: null, entered_qty: null };
  const { data: cv } = await supabase.from('unit_conversions').select('factor').eq('from_unit', u).eq('to_unit', s.unit).maybeSingle();
  if (!cv) fail(`Birim stok kodundan gelir: ${stockCode} birimi ${s.unit}. Girilen ${u} için dönüşüm tanımlı değil — miktarı ${s.unit} olarak girin ya da Ana veri → Birim dönüşümleri (/app/master-data?t=donusum) ekranına ${u}→${s.unit} ekleyin.`);
  return { unit: s.unit, qty: qty == null ? null : Math.round(qty * Number(cv.factor) * 10000) / 10000, entered_unit: u, entered_qty: qty };
}
