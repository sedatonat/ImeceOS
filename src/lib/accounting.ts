import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Muhasebe çekirdeği (0054): yardımcılar ve sabitler.
 * Kurallar veritabanında (borç = alacak, dönem kilidi, kesin fiş değişmez, yetki); burada yalnız okuma kolaylığı var.
 */

export type AccPerms = {
  org: string | null; view: boolean; post: boolean; setup: boolean; party: boolean; sales: boolean; receipt: boolean; close: boolean; reopen: boolean;
  payer: boolean;
};

/** Kullanıcının bu kuruluştaki muhasebe yetkileri (tek istekte okunur). */
export async function accPerms(supabase: SupabaseClient): Promise<AccPerms> {
  const { data: org } = await supabase.rpc('current_org');
  const keys = ['acc.books.view', 'acc.journal.post', 'acc.setup.manage', 'acc.party.manage', 'acc.sales_invoice.post', 'acc.receipt.post',
    'acc.period.close', 'acc.period.reopen', 'maliyet.invoices.decide'] as const;
  const r = await Promise.all(keys.map((k) => (org ? supabase.rpc('has_perm', { p_org: org, p_key: k }) : Promise.resolve({ data: false }))));
  const [view, post, setup, party, sales, receipt, close, reopen, payer] = r.map((x) => !!x.data);
  return { org: (org as string) ?? null, view, post, setup, party, sales, receipt, close, reopen, payer };
}

export const KIND_TR: Record<string, string> = {
  asset: 'Varlık', liability: 'Yabancı kaynak', equity: 'Özkaynak', income: 'Gelir', expense: 'Gider', cost: 'Maliyet', memo: 'Nazım',
};
export const PARTY_MODE_TR: Record<string, string> = { none: 'Cari yok', optional: 'Cari seçilebilir', required: 'Cari zorunlu' };
export const PARTY_KIND_TR: Record<string, string> = {
  customer: 'Müşteri', supplier: 'Tedarikçi', subcontractor: 'Taşeron', employee: 'Personel', other: 'Diğer',
};
export const JOURNAL_KIND_TR: Record<string, string> = { manual: 'Elle', auto: 'Otomatik', reversal: 'Ters kayıt', opening: 'Açılış', closing: 'Yıl sonu kapanışı' };
export const JOURNAL_STATUS_TR: Record<string, string> = { draft: 'Taslak', posted: 'Kesin' };
export const SALES_STATUS_TR: Record<string, string> = { draft: 'Taslak', issued: 'Kesildi', paid: 'Tahsil edildi', cancelled: 'İptal' };
export const RECEIPT_KIND_TR: Record<string, string> = { invoice: 'Fatura tahsilatı', advance: 'Avans', on_account: 'Hesaba (faturasız)' };
export const BUCKETS: [string, string][] = [['not_due', 'Vadesi gelmedi'], ['0-30', '0–30 gün'], ['31-60', '31–60 gün'], ['61-90', '61–90 gün'], ['90+', '90+ gün']];

/** Otomatik fişin kaynağı → ekran adresi ve adı. */
export const SOURCE: Record<string, [string, (id: string) => string]> = {
  invoices: ['Alış faturası', (id) => `/app/cost/invoices/${id}`],
  hakedis: ['Taşeron hakedişi', (id) => `/app/cost/progress-payments/${id}`],
  fin_payments: ['Ödeme', () => '/app/cost/payments'],
  acc_sales_invoices: ['Satış faturası', (id) => `/app/accounting/sales/${id}`],
  acc_receipts: ['Tahsilat', () => '/app/accounting/collections'],
};

/** Gelir tablosu sırası (Tekdüzen 6 ve 7). */
export const IS_ORDER = ['60', '61', '62', '63', '64', '65', '66', '67', '68', '69', '71', '72', '73', '74', '75', '76', '77', '78'];

// ── Tarih: dönem süzgeçleri ───────────────────────────────────────────────────
export const todayIso = () => new Date().toISOString().slice(0, 10);
export const monthStart = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
export const yearStart = (d = new Date()) => `${d.getFullYear()}-01-01`;
export const isoOk = (s?: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
/** ?bas=…&bit=… süzgeci; yoksa yıl başı → bugün. */
export const range = (sp: { bas?: string; bit?: string }, from = yearStart()) => ({ from: isoOk(sp.bas) ?? from, to: isoOk(sp.bit) ?? todayIso() });

/** Tutar: iki hane, Türkçe biçim. Sıfır → boş. */
export const money = (v?: number | string | null, blankZero = false) => {
  const n = Number(v ?? 0);
  if (blankZero && Math.abs(n) < 0.005) return '';
  return n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
/** Borç / alacak bakiyesi: "1.234,00 B" ya da "1.234,00 A". */
export const balanceText = (v: number) => (Math.abs(v) < 0.005 ? '0,00' : `${money(Math.abs(v))} ${v > 0 ? 'B' : 'A'}`);

/** Veritabanı hatasını kullanıcıya: satır kuralı → "yetkiniz yok", gerisi zaten Türkçe. */
export function dbMessage(e: { message: string; code?: string } | null | undefined, what = 'bu işlem') {
  if (!e) return '';
  if (/row-level security|42501|permission denied/.test(e.message + (e.code ?? ''))) return `Yetkiniz yok: ${what}.`;
  if (/duplicate key|23505/.test(e.message + (e.code ?? ''))) return 'Bu kayıt zaten var (aynı kod ya da numara).';
  return e.message.replace(/^error:\s*/i, '');
}
