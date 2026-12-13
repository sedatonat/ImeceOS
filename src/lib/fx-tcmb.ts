// TCMB (Turkish central bank) daily rate bulletin (today.xml): reads it and writes the forex buying rate to exchange_rates.
// The fetch function is injected so tests never touch the network. Tests: tests/payroll-calc.test.mjs.
import type { SupabaseClient } from '@supabase/supabase-js';
import { tx } from './tx';

export const TCMB_TODAY_URL = 'https://www.tcmb.gov.tr/kurlar/today.xml';

export type TcmbRate = {
  code: string;
  unit: number;
  name: string;
  /** Forex buying rate (used for valuation under the Turkish Tax Procedure Law), TRY per 1 unit. */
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

/** Parses today.xml. The date comes as "12.12.2026" or "12/12/2026" and is turned into ISO. */
export function parseTcmbXml(xml: string): TcmbBulletin {
  const head = xml.match(/<Tarih_Date\b([^>]*)>/);
  if (!head) throw new Error(tx('TCMB bulletin not recognised (no Tarih_Date).'));
  const attr = (n: string) => head[1].match(new RegExp(`${n}="([^"]*)"`))?.[1];
  const raw = attr('Tarih') ?? attr('Date') ?? '';
  const m = raw.match(/^(\d{2})[./](\d{2})[./](\d{4})$/);
  if (!m) throw new Error(tx('Could not read the TCMB bulletin date: {raw}', { raw }));
  // The Date attribute is in US format (MM/DD/YYYY); Tarih is in Turkish format (DD.MM.YYYY).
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
  if (!rates.length) throw new Error(tx('No rates in the TCMB bulletin.'));
  return { date, bulletinNo: attr('Bulten_No') ?? null, rates };
}

/** exchange_rates rows: entries without a forex buying rate (e.g. some cross rates) are skipped. */
export function toRateRows(b: TcmbBulletin, codes?: string[]) {
  return b.rates.filter((r) => r.forexBuying && (!codes || codes.includes(r.code))).map((r) => ({ rate_date: b.date, currency: r.code, rate_try: r.forexBuying as number }));
}

/** Downloads the bulletin (fetch is injected so tests can fake it). */
export async function fetchTcmb(fetcher: typeof fetch = fetch, url = TCMB_TODAY_URL): Promise<TcmbBulletin> {
  const res = await fetcher(url, { headers: { accept: 'application/xml' }, cache: 'no-store' } as RequestInit);
  if (!res.ok) throw new Error(tx('TCMB responded {status}', { status: res.status }));
  return parseTcmbXml(await res.text());
}

/**
 * Writes the rates: rows not tied to an organisation (readable by all); updates an existing day and currency.
 * Needs the service role client (shared list).
 */
export async function saveTcmbRates(admin: SupabaseClient, b: TcmbBulletin, codes?: string[]) {
  const rows = toRateRows(b, codes);
  if (!rows.length) return { date: b.date, saved: 0 };
  const { error } = await admin.from('exchange_rates').upsert(rows, { onConflict: 'rate_date,currency' });
  if (error) throw new Error(error.message);
  return { date: b.date, saved: rows.length };
}
