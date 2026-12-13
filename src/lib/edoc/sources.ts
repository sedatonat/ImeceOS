// Source adapters: turn a business record into a source-independent invoice / despatch object.
// The e-document layer never reads business tables itself; it only receives InvoiceData / DespatchData.
//
// Sales invoice: the "e-invoice draft" button on Accounting › Sales invoices detail calls invoiceFromSalesInvoice;
// the document record gets source_type = 'sales_invoice', source_id = the sales invoice id.
// Text written into the document itself is always Turkish (tx(..., 'tr')): Turkish law requires Turkish invoices.
import type { SupabaseClient } from '@supabase/supabase-js';
import { billingCalc, billingOpts } from '@/lib/finance';
import { tx, L } from '../tx';
import type { EdocSettings } from './port';
import type { DespatchData, InvoiceData, InvoiceLine, Party } from './ubl';

/** Seller / sender party from the organisation settings. */
export function senderParty(s: EdocSettings | null): Party {
  return { id: s?.sender_vkn ?? '', name: s?.sender_name ?? '', taxOffice: s?.tax_office ?? undefined, street: s?.street ?? undefined, district: s?.district ?? undefined, city: s?.city ?? undefined, country: 'Türkiye' };
}

/** VAT withholding: 601 = engineering and architecture services performed with construction works (4/10). Verify the code list with GİB. */
export const WITHHOLDING_CODES: { code: string; label: string; rate: number }[] = L([
  { code: '601', label: 'Construction works and the engineering-architecture, survey and design performed with them (4/10)', rate: 40 },
  { code: '602', label: 'Survey, planning and design, consultancy, audit (9/10)', rate: 90 },
  { code: '603', label: 'Alteration, maintenance and repair of machinery, equipment, fixtures and vehicles (7/10)', rate: 70 },
  { code: '604', label: 'Catering service (5/10)', rate: 50 },
  { code: '606', label: 'Labour supply services (9/10)', rate: 90 },
  { code: '624', label: 'Freight transport service (2/10)', rate: 20 },
]);

export type BillingDraftInput = {
  billingId: string;
  customer: Party;
  /** Withholding code; when omitted, 601 is used according to the contract's VAT withholding setting. */
  withholdingCode?: string | null;
};

/** e-invoice object from a client progress payment (fin_client_billings). Number and ETTN are assigned at send time. */
export async function invoiceFromBilling(supabase: SupabaseClient, input: BillingDraftInput, settings: EdocSettings | null) {
  const { data: b } = await supabase.from('fin_client_billings').select('*, fin_client_billing_lines(sov_id, cum_pct)').eq('id', input.billingId).maybeSingle();
  if (!b) throw new Error(tx('Progress payment not found, or you may not view it.'));
  if (!['certified', 'paid'].includes(b.status)) throw new Error(tx('An invoice can only be issued from a progress payment approved by the client.'));
  const [{ data: k }, { data: sov }, { data: prev }] = await Promise.all([
    supabase.from('fin_prime_contracts').select('*').eq('id', b.contract_id).maybeSingle(),
    supabase.from('fin_prime_sov').select('id, amount').eq('contract_id', b.contract_id),
    supabase.from('fin_client_billings').select('fin_client_billing_lines(sov_id, cum_pct)').eq('contract_id', b.contract_id).eq('period_no', b.period_no - 1).maybeSingle(),
  ]);
  const amount = new Map((sov ?? []).map((s: any) => [s.id, Number(s.amount)]));
  const pp = new Map(((prev?.fin_client_billing_lines ?? []) as any[]).map((l) => [l.sov_id, Number(l.cum_pct)]));
  const c = billingCalc(((b.fin_client_billing_lines ?? []) as any[]).map((l) => ({ amount: amount.get(l.sov_id) ?? 0, cum_pct: Number(l.cum_pct), prev_pct: pp.get(l.sov_id) ?? 0 })), b, billingOpts(k));
  const taxable = Math.round((c.base - Number(b.advance_recovery)) * 100) / 100;
  if (!(taxable > 0)) throw new Error(tx('This progress payment has no amount to invoice.'));
  const whCode = input.withholdingCode ?? (k?.vat_wh_enabled ? '601' : null);
  const whRate = whCode ? (k?.vat_wh_enabled && Number(k.vat_wh_den) ? (Number(k.vat_wh_num) / Number(k.vat_wh_den)) * 100 : WITHHOLDING_CODES.find((w) => w.code === whCode)?.rate ?? 40) : undefined;
  const line: InvoiceLine = {
    name: `${k?.number ?? ''} ${k?.title ?? ''} · ${tx('progress payment no. {no} (period end {end}), value of works', { no: b.period_no, end: b.period_end }, 'tr')}`.trim(),
    qty: 1, unit: 'C62', unitPrice: taxable, vatRate: Number(b.vat_pct),
    ...(whCode ? { withholdingCode: whCode, withholdingRate: whRate } : {}),
  };
  const notes = [tx('Progress payment no: {no}', { no: b.period_no }, 'tr')];
  if (Number(b.advance_recovery)) notes.push(tx('Advance recovery has been deducted: {amount}', { amount: `${Number(b.advance_recovery).toFixed(2)} ${k?.currency ?? 'TRY'}` }, 'tr'));
  if (c.retention) notes.push(tx('Retention is deducted at payment: {amount}', { amount: `${c.retention.toFixed(2)} ${k?.currency ?? 'TRY'}` }, 'tr'));
  const data: Omit<InvoiceData, 'kind' | 'ettn' | 'number'> = {
    scenario: 'TICARI', typeCode: whCode ? 'TEVKIFAT' : 'SATIS', issueDate: new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' }),
    currency: k?.currency ?? 'TRY', supplier: senderParty(settings), customer: input.customer, lines: [line], notes,
  };
  return { data, source_type: 'client_billing' as const, source_id: b.id as string };
}

/** e-invoice object from an accounting sales invoice (acc_sales_invoices, 0054). The buyer comes from the party card. */
export async function invoiceFromSalesInvoice(supabase: SupabaseClient, id: string, settings: EdocSettings | null) {
  const { data: si } = await supabase.from('acc_sales_invoices').select('*, acc_parties(name, tax_no, tax_office, address)').eq('id', id).maybeSingle();
  if (!si) throw new Error(tx('Sales invoice not found, or you may not view it.'));
  if (si.status !== 'issued' && si.status !== 'paid') throw new Error(tx('An e-invoice can only be opened from a posted sales invoice.'));
  const p: any = si.acc_parties ?? {};
  const taxId = String(p.tax_no ?? '').replace(/\D/g, '');
  if (taxId.length !== 10 && taxId.length !== 11) throw new Error(tx("The party's VKN / TCKN is missing. Enter it under Accounting › Accounts."));
  const customer: Party = { id: taxId, name: p.name, taxOffice: p.tax_office ?? undefined, street: p.address ?? undefined, country: 'Türkiye' };
  const vat = Number(si.vat_amount), withheld = Number(si.vat_withheld);
  const whRate = withheld > 0 && vat > 0 ? Math.round((withheld / vat) * 10000) / 100 : undefined;
  const line: InvoiceLine = {
    name: si.description, qty: 1, unit: 'C62', unitPrice: Number(si.net_amount), vatRate: Number(si.vat_pct),
    ...(whRate ? { withholdingCode: '601', withholdingRate: whRate } : {}),
  };
  const notes = [tx('Invoice no (accounting): {no}', { no: si.number ?? '—' }, 'tr')];
  if (Number(si.withholding)) notes.push(tx('Withholding tax is deducted at payment: {amount}', { amount: `${Number(si.withholding).toFixed(2)} ${si.currency}` }, 'tr'));
  if (Number(si.retention)) notes.push(tx('Retention is deducted at payment: {amount}', { amount: `${Number(si.retention).toFixed(2)} ${si.currency}` }, 'tr'));
  if (Number(si.advance_recovery)) notes.push(tx('Advance recovery: {amount}', { amount: `${Number(si.advance_recovery).toFixed(2)} ${si.currency}` }, 'tr'));
  const data: Omit<InvoiceData, 'kind' | 'ettn' | 'number'> = {
    scenario: 'TICARI', typeCode: whRate ? 'TEVKIFAT' : 'SATIS', issueDate: si.invoice_date,
    currency: si.currency ?? 'TRY', supplier: senderParty(settings), customer, lines: [line], notes,
  };
  return { data, customer, source_type: 'sales_invoice' as const, source_id: si.id as string };
}

export type ShipmentDraftInput = { shipmentId: string; customer: Party; plate?: string; driver?: { firstName: string; familyName: string; tckn: string } };

/** e-despatch object from a shipment: pack items become lines; without them the shipment description is the single line. */
export async function despatchFromShipment(supabase: SupabaseClient, input: ShipmentDraftInput, settings: EdocSettings | null) {
  const { data: sh } = await supabase.from('shipments').select('id, scn, description, created_at, packs(pack_no, pack_items(qty, po_lines(description, unit)))').eq('id', input.shipmentId).maybeSingle();
  if (!sh) throw new Error(tx('Shipment not found, or you may not view it.'));
  const unitCode = (u?: string | null) => ({ EA: 'C62', PCS: 'C62', AD: 'C62', ADET: 'C62', M: 'MTR', MT: 'MTR', KG: 'KGM', TON: 'TNE', M2: 'MTK', M3: 'MTQ', SET: 'SET', LT: 'LTR' } as Record<string, string>)[(u ?? '').toUpperCase()] ?? 'C62';
  const lines = ((sh.packs ?? []) as any[]).flatMap((p) => ((p.pack_items ?? []) as any[]).map((i) => ({ name: `${i.po_lines?.description ?? tx('Material', undefined, 'tr')} (${tx('pack {no}', { no: p.pack_no }, 'tr')})`, qty: Number(i.qty), unit: unitCode(i.po_lines?.unit) })));
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const data: Omit<DespatchData, 'ettn' | 'number'> = {
    issueDate: today, shipDate: today, supplier: senderParty(settings), customer: input.customer, plate: input.plate, driver: input.driver,
    lines: lines.length ? lines : [{ name: sh.description, qty: 1, unit: 'C62' }], notes: [tx('Shipment: {no}', { no: sh.scn ?? sh.id }, 'tr')],
  };
  return { data, source_type: 'shipment' as const, source_id: sh.id as string };
}
