// TCMB günlük kur bülteni (today.xml): okur, döviz alış kurunu exchange_rates tablosuna yazar.
// The fetch function is injected so tests never touch the network. Tests: tests/payroll-calc.test.mjs.
import type { SupabaseClient } from '@supabase/supabase-js';

export const TCMB_TODAY_URL = 'https://www.tcmb.gov.tr/kurlar/today.xml';

export type TcmbRate = {
  code: string;
  unit: number;
  name: string;
  /** Döviz alış (VUK değerlemesinde kullanılan), 1 birim için TRY. */
  forexBuying: number | null;
  forexSelling: number | null;
  banknoteBuying: number | null;
  banknoteSelling: number | null;
};

export type TcmbBulletin = { date: string; bulletinNo: string | null; rates: TcmbRate[] };

const num = (s: string | undefined) => {
  const v = (s ?? '').trim();
  if (!v) return null;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/** today.xml metnini çözer. Tarih "12.12.2026" ya da "12/12/2026" biçiminde gelir; ISO'ya çevrilir. */
export function parseTcmbXml(xml: string): TcmbBulletin {
  const head = xml.match(/<Tarih_Date\b([^>]*)>/);
  if (!head) throw new Error('TCMB bülteni tanınmadı (Tarih_Date yok).');
  const attr = (n: string) => head[1].match(new RegExp(`${n}="([^"]*)"`))?.[1];
  const raw = attr('Tarih') ?? attr('Date') ?? '';
  const m = raw.match(/^(\d{2})[./](\d{2})[./](\d{4})$/);
  if (!m) throw new Error(`TCMB bülten tarihi okunamadı: ${raw}`);
  // Date özniteliği ABD biçimi (AA/GG/YYYY); Tarih Türk biçimi (GG.AA.YYYY).
  const date = attr('Tarih') ? `${m[3]}-${m[2]}-${m[1]}` : `${m[3]}-${m[1]}-${m[2]}`;
  const rates: TcmbRate[] = [];
  for (const c of xml.matchAll(/<Currency\b([^>]*)>([\s\S]*?)<\/Currency>/g)) {
    const code = (c[1].match(/CurrencyCode="([A-Z]{3})"/) ?? c[1].match(/Kod="([A-Z]{3})"/))?.[1];
    if (!code) continue;
    const field = (n: string) => c[2].match(new RegExp(`<${n}>([^<]*)</${n}>`))?.[1];
    const unit = num(field('Unit')) ?? 1;
    const per = (v: number | null) => (v == null ? null : Math.round((v / unit) * 1e6) / 1e6);
    rates.push({ code, unit, name: (field('Isim') ?? field('CurrencyName') ?? code).trim(), forexBuying: per(num(field('ForexBuying'))), forexSelling: per(num(field('ForexSelling'))), banknoteBuying: per(num(field('BanknoteBuying'))), banknoteSelling: per(num(field('BanknoteSelling'))) });
  }
  if (!rates.length) throw new Error('TCMB bülteninde kur yok.');
  return { date, bulletinNo: attr('Bulten_No') ?? null, rates };
}

/** exchange_rates satırları: döviz alış yoksa (ör. bazı çapraz kurlar) atlanır. */
export function toRateRows(b: TcmbBulletin, codes?: string[]) {
  return b.rates.filter((r) => r.forexBuying && (!codes || codes.includes(r.code))).map((r) => ({ rate_date: b.date, currency: r.code, rate_try: r.forexBuying as number }));
}

/** Bülteni indirir (fetch dışarıdan verilir: testte taklit edilir). */
export async function fetchTcmb(fetcher: typeof fetch = fetch, url = TCMB_TODAY_URL): Promise<TcmbBulletin> {
  const res = await fetcher(url, { headers: { accept: 'application/xml' }, cache: 'no-store' } as RequestInit);
  if (!res.ok) throw new Error(`TCMB yanıtı ${res.status}`);
  return parseTcmbXml(await res.text());
}

/**
 * Kurları yazar: kuruluşa bağlı olmayan (herkesin okuduğu) satırlar; aynı gün ve döviz varsa günceller.
 * Service role istemcisi gerekir (paylaşılan liste).
 */
export async function saveTcmbRates(admin: SupabaseClient, b: TcmbBulletin, codes?: string[]) {
  const rows = toRateRows(b, codes);
  if (!rows.length) return { date: b.date, saved: 0 };
  const { error } = await admin.from('exchange_rates').upsert(rows, { onConflict: 'rate_date,currency' });
  if (error) throw new Error(error.message);
  return { date: b.date, saved: rows.length };
}
