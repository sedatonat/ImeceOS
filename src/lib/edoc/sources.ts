// Kaynak bağdaştırıcıları: iş kaydını kaynaktan bağımsız fatura / irsaliye nesnesine çevirir.
// Source adapters. The e-document layer never reads business tables itself; it only receives InvoiceData / DespatchData.
//
// Satış faturası: Muhasebe › Satış faturaları detayındaki "E-fatura taslağı" düğmesi invoiceFromSalesInvoice'ı çağırır;
// belge kaydında source_type = 'sales_invoice', source_id = satış faturasının id'si olur.
import type { SupabaseClient } from '@supabase/supabase-js';
import { billingCalc, billingOpts } from '@/lib/finance';
import type { EdocSettings } from './port';
import type { DespatchData, InvoiceData, InvoiceLine, Party } from './ubl';

/** Kuruluş ayarından satıcı / gönderen tarafı. */
export function senderParty(s: EdocSettings | null): Party {
  return { id: s?.sender_vkn ?? '', name: s?.sender_name ?? '', taxOffice: s?.tax_office ?? undefined, street: s?.street ?? undefined, district: s?.district ?? undefined, city: s?.city ?? undefined, country: 'Türkiye' };
}

/** KDV tevkifatı: 601 = yapım işleri ile birlikte ifa edilen mühendislik-mimarlık hizmetleri (4/10). Kod listesi GİB'den doğrulanmalı. */
export const WITHHOLDING_CODES: { code: string; label: string; rate: number }[] = [
  { code: '601', label: 'Yapım işleri ve birlikte ifa edilen mühendislik-mimarlık, etüt-proje (4/10)', rate: 40 },
  { code: '602', label: 'Etüt, plan-proje, danışmanlık, denetim (9/10)', rate: 90 },
  { code: '603', label: 'Makine, teçhizat, demirbaş ve taşıtlara ait tadil, bakım ve onarım (7/10)', rate: 70 },
  { code: '604', label: 'Yemek servis hizmeti (5/10)', rate: 50 },
  { code: '606', label: 'İşgücü temin hizmetleri (9/10)', rate: 90 },
  { code: '624', label: 'Yük taşımacılığı hizmeti (2/10)', rate: 20 },
];

export type BillingDraftInput = {
  billingId: string;
  customer: Party;
  /** Tevkifat kodu; verilmezse sözleşmedeki KDV tevkifatı ayarına göre 601 kullanılır. */
  withholdingCode?: string | null;
};

/** İşveren hakedişinden (fin_client_billings) e-fatura nesnesi. Numara ve ETTN gönderimde verilir. */
export async function invoiceFromBilling(supabase: SupabaseClient, input: BillingDraftInput, settings: EdocSettings | null) {
  const { data: b } = await supabase.from('fin_client_billings').select('*, fin_client_billing_lines(sov_id, cum_pct)').eq('id', input.billingId).maybeSingle();
  if (!b) throw new Error('Hakediş bulunamadı ya da görme yetkiniz yok.');
  if (!['certified', 'paid'].includes(b.status)) throw new Error('Yalnız işverence onaylanmış hakedişten fatura kesilir.');
  const [{ data: k }, { data: sov }, { data: prev }] = await Promise.all([
    supabase.from('fin_prime_contracts').select('*').eq('id', b.contract_id).maybeSingle(),
    supabase.from('fin_prime_sov').select('id, amount').eq('contract_id', b.contract_id),
    supabase.from('fin_client_billings').select('fin_client_billing_lines(sov_id, cum_pct)').eq('contract_id', b.contract_id).eq('period_no', b.period_no - 1).maybeSingle(),
  ]);
  const amount = new Map((sov ?? []).map((s: any) => [s.id, Number(s.amount)]));
  const pp = new Map(((prev?.fin_client_billing_lines ?? []) as any[]).map((l) => [l.sov_id, Number(l.cum_pct)]));
  const c = billingCalc(((b.fin_client_billing_lines ?? []) as any[]).map((l) => ({ amount: amount.get(l.sov_id) ?? 0, cum_pct: Number(l.cum_pct), prev_pct: pp.get(l.sov_id) ?? 0 })), b, billingOpts(k));
  const taxable = Math.round((c.base - Number(b.advance_recovery)) * 100) / 100;
  if (!(taxable > 0)) throw new Error('Bu hakedişte faturalanacak tutar yok.');
  const whCode = input.withholdingCode ?? (k?.vat_wh_enabled ? '601' : null);
  const whRate = whCode ? (k?.vat_wh_enabled && Number(k.vat_wh_den) ? (Number(k.vat_wh_num) / Number(k.vat_wh_den)) * 100 : WITHHOLDING_CODES.find((w) => w.code === whCode)?.rate ?? 40) : undefined;
  const line: InvoiceLine = {
    name: `${k?.number ?? ''} ${k?.title ?? ''} · ${b.period_no}. hakediş (dönem sonu ${b.period_end}) iş bedeli`.trim(),
    qty: 1, unit: 'C62', unitPrice: taxable, vatRate: Number(b.vat_pct),
    ...(whCode ? { withholdingCode: whCode, withholdingRate: whRate } : {}),
  };
  const notes = [`Hakediş no: ${b.period_no}`];
  if (Number(b.advance_recovery)) notes.push(`Avans mahsubu düşülmüştür: ${Number(b.advance_recovery).toFixed(2)} ${k?.currency ?? 'TRY'}`);
  if (c.retention) notes.push(`Teminat kesintisi ödemede yapılır: ${c.retention.toFixed(2)} ${k?.currency ?? 'TRY'}`);
  const data: Omit<InvoiceData, 'kind' | 'ettn' | 'number'> = {
    scenario: 'TICARI', typeCode: whCode ? 'TEVKIFAT' : 'SATIS', issueDate: new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' }),
    currency: k?.currency ?? 'TRY', supplier: senderParty(settings), customer: input.customer, lines: [line], notes,
  };
  return { data, source_type: 'client_billing' as const, source_id: b.id as string };
}

/** Muhasebe satış faturasından (acc_sales_invoices, 0054) e-fatura nesnesi. Alıcı cari kartından gelir. */
export async function invoiceFromSalesInvoice(supabase: SupabaseClient, id: string, settings: EdocSettings | null) {
  const { data: si } = await supabase.from('acc_sales_invoices').select('*, acc_parties(name, tax_no, tax_office, address)').eq('id', id).maybeSingle();
  if (!si) throw new Error('Satış faturası bulunamadı ya da görme yetkiniz yok.');
  if (si.status !== 'issued' && si.status !== 'paid') throw new Error('Yalnız kesinleşmiş satış faturasından e-fatura açılır.');
  const p: any = si.acc_parties ?? {};
  const taxId = String(p.tax_no ?? '').replace(/\D/g, '');
  if (taxId.length !== 10 && taxId.length !== 11) throw new Error('Carinin VKN / TCKN alanı eksik. Muhasebe › Cariler ekranından girin.');
  const customer: Party = { id: taxId, name: p.name, taxOffice: p.tax_office ?? undefined, street: p.address ?? undefined, country: 'Türkiye' };
  const vat = Number(si.vat_amount), withheld = Number(si.vat_withheld);
  const whRate = withheld > 0 && vat > 0 ? Math.round((withheld / vat) * 10000) / 100 : undefined;
  const line: InvoiceLine = {
    name: si.description, qty: 1, unit: 'C62', unitPrice: Number(si.net_amount), vatRate: Number(si.vat_pct),
    ...(whRate ? { withholdingCode: '601', withholdingRate: whRate } : {}),
  };
  const notes = [`Fatura no (muhasebe): ${si.number ?? '—'}`];
  if (Number(si.withholding)) notes.push(`Stopaj ödemede kesilir: ${Number(si.withholding).toFixed(2)} ${si.currency}`);
  if (Number(si.retention)) notes.push(`Teminat kesintisi ödemede yapılır: ${Number(si.retention).toFixed(2)} ${si.currency}`);
  if (Number(si.advance_recovery)) notes.push(`Avans mahsubu: ${Number(si.advance_recovery).toFixed(2)} ${si.currency}`);
  const data: Omit<InvoiceData, 'kind' | 'ettn' | 'number'> = {
    scenario: 'TICARI', typeCode: whRate ? 'TEVKIFAT' : 'SATIS', issueDate: si.invoice_date,
    currency: si.currency ?? 'TRY', supplier: senderParty(settings), customer, lines: [line], notes,
  };
  return { data, customer, source_type: 'sales_invoice' as const, source_id: si.id as string };
}

export type ShipmentDraftInput = { shipmentId: string; customer: Party; plate?: string; driver?: { firstName: string; familyName: string; tckn: string } };

/** Sevkiyattan (shipments) e-irsaliye nesnesi: paket kalemleri satır olur; yoksa sevkiyat açıklaması tek satırdır. */
export async function despatchFromShipment(supabase: SupabaseClient, input: ShipmentDraftInput, settings: EdocSettings | null) {
  const { data: sh } = await supabase.from('shipments').select('id, scn, description, created_at, packs(pack_no, pack_items(qty, po_lines(description, unit)))').eq('id', input.shipmentId).maybeSingle();
  if (!sh) throw new Error('Sevkiyat bulunamadı ya da görme yetkiniz yok.');
  const unitCode = (u?: string | null) => ({ EA: 'C62', PCS: 'C62', AD: 'C62', ADET: 'C62', M: 'MTR', MT: 'MTR', KG: 'KGM', TON: 'TNE', M2: 'MTK', M3: 'MTQ', SET: 'SET', LT: 'LTR' } as Record<string, string>)[(u ?? '').toUpperCase()] ?? 'C62';
  const lines = ((sh.packs ?? []) as any[]).flatMap((p) => ((p.pack_items ?? []) as any[]).map((i) => ({ name: `${i.po_lines?.description ?? 'Malzeme'} (paket ${p.pack_no})`, qty: Number(i.qty), unit: unitCode(i.po_lines?.unit) })));
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const data: Omit<DespatchData, 'ettn' | 'number'> = {
    issueDate: today, shipDate: today, supplier: senderParty(settings), customer: input.customer, plate: input.plate, driver: input.driver,
    lines: lines.length ? lines : [{ name: sh.description, qty: 1, unit: 'C62' }], notes: [`Sevkiyat: ${sh.scn ?? sh.id}`],
  };
  return { data, source_type: 'shipment' as const, source_id: sh.id as string };
}
